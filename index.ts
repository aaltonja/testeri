import * as fs from 'fs';
import * as _ from 'lodash';

export interface Task {
  id: number;
  title: string;
  completed: boolean;
  userId: number;
}

interface Company {
  name: string;
}

export interface User {
  id: number;
  name: string;
  company: Company;
}

type FormattedTask = `${number}. ${string} -${string}`;

interface TaskStatus {
  'Valmiit työt': FormattedTask[];
  'Keskeneräiset työt': FormattedTask[];
}

type CompanyTasks = Record<string, TaskStatus>;
type Result = CompanyTasks[];

// Validation boundary: narrow untrusted JSON values to the fields used by the program.
function assertObject(value: unknown, location: string): asserts value is Record<string, unknown> {
  if (!_.isPlainObject(value)) {
    throw new Error(`${location}: expected an object`);
  }
}

function assertId(value: unknown, location: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error(`${location}: expected a safe integer`);
  }
}

function assertString(value: unknown, location: string): asserts value is string {
  if (typeof value !== 'string') {
    throw new Error(`${location}: expected a string`);
  }
}

function parseTask(value: unknown, location: string): Task {
  assertObject(value, location);
  assertId(value.id, `${location}.id`);
  assertId(value.userId, `${location}.userId`);
  assertString(value.title, `${location}.title`);
  if (typeof value.completed !== 'boolean') {
    throw new Error(`${location}.completed: expected a boolean`);
  }
  return {
    id: value.id,
    userId: value.userId,
    title: value.title,
    completed: value.completed,
  };
}

function parseUser(value: unknown, location: string): User {
  assertObject(value, location);
  assertId(value.id, `${location}.id`);
  assertString(value.name, `${location}.name`);
  assertObject(value.company, `${location}.company`);
  assertString(value.company.name, `${location}.company.name`);
  return { id: value.id, name: value.name, company: { name: value.company.name } };
}

function parseRecords<T extends { id: number }>(
  value: unknown,
  filename: string,
  parseRecord: (record: unknown, location: string) => T
): T[] {
  if (!Array.isArray(value)) {
    throw new Error(`${filename}: expected an array`);
  }
  const ids = new Set<number>();
  return value.map((record: unknown, index: number) => {
    const location = `${filename}[${index}]`;
    const parsed = parseRecord(record, location);
    if (ids.has(parsed.id)) {
      throw new Error(`${location}.id: duplicate id ${parsed.id}`);
    }
    ids.add(parsed.id);
    return parsed;
  });
}

// File access and JSON parsing are kept separate from record validation.
function readJson(filename: string): unknown {
  const contents = fs.readFileSync(filename, 'utf8');
  try {
    return JSON.parse(contents);
  } catch (error) {
    if (error instanceof SyntaxError) {
      const syntaxError = new SyntaxError(`${filename}: invalid JSON: ${error.message}`);
      syntaxError.cause = error;
      throw syntaxError;
    }
    throw error;
  }
}

export function formatTaskString({ id, title }: Task, userName: string): FormattedTask {
  return `${id}. ${title} -${userName}`;
}

/**
 * Groups tasks by company, sorting company names while preserving task input order.
 * Scales to large datasets by indexing tasks by user ID to avoid repeated filtering.
 * @throws {Error} If a task refers to a user that is not in `users`.
 */
export function groupTasksByCompany(users: User[], tasks: Task[]): CompanyTasks {
  const userMap = _.keyBy(users, 'id');

  // Sort tasks by ID to ensure consistent ordering within each company
  const sortedTasks = _.sortBy(tasks, 'id');

  // Index tasks by user ID while validating user references. O(T) instead of O(C × T).
  const tasksByUserId = _.groupBy(sortedTasks, (task) => {
    if (!Object.hasOwn(userMap, task.userId)) {
      throw new Error(`Task ${task.id}: user ${task.userId} not found`);
    }
    return task.userId;
  });

  // Group users by company and sort company names alphabetically
  const groupedByCompany = _.groupBy(users, (user) => user.company.name);
  const sortedCompanyNames = Object.keys(groupedByCompany).sort();

  return _.reduce(
    sortedCompanyNames,
    (acc: CompanyTasks, companyName: string) => {
      const companyUsers = groupedByCompany[companyName];

      acc[companyName] = {
        'Valmiit työt': [],
        'Keskeneräiset työt': [],
      };

      companyUsers.forEach((user) => {
        const userTasks = tasksByUserId[user.id] || [];
        userTasks.forEach((task) => {
          const status = task.completed ? 'Valmiit työt' : 'Keskeneräiset työt';
          acc[companyName][status].push(formatTaskString(task, user.name));
        });
      });

      return acc;
    },
    {}
  );
}

if (require.main === module) {
  try {
    // in case npm run start > output.json 2> run.log
    console.error('[INFO] Loading tasks.json...');
    const taskData = readJson('tasks.json');

    console.error('[INFO] Loading users.json...');
    const userData = readJson('users.json');

    console.error('[INFO] Validating and parsing tasks...');
    const tasks = parseRecords(taskData, 'tasks.json', parseTask);
    console.error(`[INFO] Parsed ${tasks.length} tasks`);

    console.error('[INFO] Validating and parsing users...');
    const users = parseRecords(userData, 'users.json', parseUser);
    console.error(`[INFO] Parsed ${users.length} users`);

    console.error('[INFO] Grouping tasks by company...');
    const result: Result = [groupTasksByCompany(users, tasks)];

    const companyCount = Object.keys(result[0]).length;
    console.error(`[INFO] Grouped into ${companyCount} companies`);

    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[ERROR] ${message}`);
    process.exit(1);
  }
}
