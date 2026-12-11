import { isIsoDate, isMonday } from './dates.js';
import { HttpError } from './http.js';

/**
 * A small request validator. A schema maps every accepted field to a spec
 * built with required(), optional() or nullable() around a type parser.
 * Unknown fields are rejected, so clients can never write fields that only
 * the API sets (ids, timestamps, S3 keys, processing results).
 */

const invalid = (name, problem) => new HttpError(400, `${name} ${problem}`);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const types = {
  /** Trimmed text of at most `max` characters; `min: 1` makes it non-empty. */
  text(max, { min = 0 } = {}) {
    return (value, name) => {
      if (typeof value !== 'string') throw invalid(name, 'must be text');
      const text = value.trim();
      if (text.length < min) throw invalid(name, 'must not be empty');
      if (text.length > max) throw invalid(name, `must be at most ${max} characters`);
      return text;
    };
  },

  bool() {
    return (value, name) => {
      if (typeof value !== 'boolean') throw invalid(name, 'must be true or false');
      return value;
    };
  },

  int(min, max) {
    return (value, name) => {
      if (!Number.isInteger(value) || value < min || value > max) {
        throw invalid(name, `must be a whole number from ${min} to ${max}`);
      }
      return value;
    };
  },

  oneOf(values) {
    return (value, name) => {
      if (!values.includes(value)) throw invalid(name, `must be one of: ${values.join(', ')}`);
      return value;
    };
  },

  date() {
    return (value, name) => {
      if (!isIsoDate(value)) throw invalid(name, 'must be a date in YYYY-MM-DD format');
      return value;
    };
  },

  /** A week, named by the date of its Monday. */
  monday() {
    return (value, name) => {
      if (!isMonday(value)) throw invalid(name, 'must be the Monday that starts a week (YYYY-MM-DD)');
      return value;
    };
  },

  /** "HH:MM"; an end time may also be "24:00" (midnight at the end of the day). */
  time({ endOfDay = false } = {}) {
    return (value, name) => {
      if (typeof value !== 'string' || !(TIME.test(value) || (endOfDay && value === '24:00'))) {
        throw invalid(name, 'must be a time in HH:MM format');
      }
      return value;
    };
  },

  uuid() {
    return (value, name) => {
      if (typeof value !== 'string' || !UUID.test(value)) throw invalid(name, 'must be an id');
      return value.toLowerCase();
    };
  },

  list(item, max) {
    return (value, name) => {
      if (!Array.isArray(value)) throw invalid(name, 'must be a list');
      if (value.length > max) throw invalid(name, `can have at most ${max} items`);
      return value.map((entry, i) => item(entry, `${name}[${i}]`));
    };
  },

  /** A nested object. Its fields are optional unless `partial` is false. */
  object(schema, { partial = true } = {}) {
    return (value, name) => validate(schema, value, { partial, prefix: `${name}.` });
  },
};

export const required = (parse) => ({ parse, required: true });
export const optional = (parse) => ({ parse });
export const nullable = (parse) => ({ parse, nullable: true });

/**
 * Returns the cleaned fields of `body`. With `partial`, missing required
 * fields are allowed (PATCH); without it they are an error (POST).
 */
export function validate(schema, body, { partial = false, prefix = '' } = {}) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, prefix ? `${prefix.slice(0, -1)} must be an object` : 'Request body must be a JSON object');
  }
  for (const key of Object.keys(body)) {
    if (!Object.hasOwn(schema, key)) throw new HttpError(400, `Unknown field: ${prefix}${key}`);
  }

  const clean = {};
  for (const [key, spec] of Object.entries(schema)) {
    const name = prefix + key;
    const value = body[key];
    if (value === undefined) {
      if (spec.required && !partial) throw invalid(name, 'is required');
      continue;
    }
    if (value === null) {
      if (!spec.nullable) throw invalid(name, 'must not be null');
      clean[key] = null;
      continue;
    }
    clean[key] = spec.parse(value, name);
  }
  return clean;
}
