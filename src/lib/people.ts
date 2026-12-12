import { invalid, keys, list, object, string } from './validation.ts';

export type Person = { person: string; id?: string };

function normalized(value: unknown, field: string) {
  return string(value, field).normalize('NFC');
}

export class People {
  readonly entries = new Map<string, Person>();
  private readonly folded = new Map<string, Person>();
  private readonly aliases = new Map<string, string | null>();
  private readonly fixed: boolean;
  hasIds = false;

  constructor(value?: unknown, field = 'people') {
    this.fixed = value !== undefined;
    if (this.fixed) list(value, field).forEach((entry, i) => this.add(entry, field + '.' + i));
  }

  private add(value: unknown, field: string, nameKey = 'name') {
    const row = typeof value === 'string' ? undefined : object(value, field);
    if (row) keys(row, ['name', 'id'], field);
    const nameField = row ? field + '.' + nameKey : field;
    const person = normalized(row ? row.name : value, nameField);
    const id = row?.id === undefined ? undefined : string(row.id, field + '.id');
    const key = id ?? person;
    const previous = this.folded.get(person.toLowerCase());
    if (previous && (!previous.id || !id)) invalid('People with the same name need distinct IDs.', nameField);
    if (this.entries.has(key)) invalid('Person IDs must be unique.', id ? field + '.id' : nameField);
    if (this.entries.size >= 200) invalid('At most 200 people are allowed.', field);
    const entry = id ? { person, id } : { person };
    if (id) this.hasIds = true;
    this.entries.set(key, entry);
    this.folded.set(person.toLowerCase(), entry);
    if (previous) this.aliases.set(previous.person, null);
    this.aliases.set(person, previous ? null : key);
    return key;
  }

  resolve(value: unknown, field: string): string {
    const reference = string(value, field);
    if (this.entries.has(reference)) return reference;
    const name = reference.normalize('NFC');
    const key = this.aliases.get(name);
    if (key) return key;
    if (key === null) invalid('Use an ID for this ambiguous name.', field);
    if (this.fixed) invalid('Choose a person in people.', field);
    return this.add(name, field);
  }

  balance(entry: Record<string, unknown>, field: string) {
    if (entry.id === undefined) return this.resolve(entry.person, field + '.person');
    if (!this.fixed) return this.add({ name: entry.person, id: entry.id }, field, 'person');
    const id = string(entry.id, field + '.id');
    const match = this.entries.get(id);
    if (!match?.id) invalid('Choose a person ID in people.', field + '.id');
    if (match.person !== normalized(entry.person, field + '.person')) invalid('Name does not match the roster.', field + '.person');
    return id;
  }

  recipients(value: unknown, field: string) {
    const seen = new Set<string>();
    return list(value, field).map((entry, i) => {
      const path = field + '.' + i;
      const key = this.resolve(entry, path);
      if (seen.has(key)) invalid('A recipient can appear only once.', path);
      seen.add(key);
      return key;
    });
  }
}
