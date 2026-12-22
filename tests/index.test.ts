import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { formatTaskString, groupTasksByCompany, Task, User } from '../index';

const program = path.join(__dirname, '..', 'index.js');
const users: User[] = [
  { id: 1, name: 'Anna', company: { name: 'Company A' } },
  { id: 2, name: 'Matti', company: { name: 'Company A' } },
  { id: 3, name: 'Liisa', company: { name: 'Company B' } },
];
const tasks: Task[] = [
  { id: 1, title: 'First task', completed: true, userId: 1 },
  { id: 2, title: 'Second task', completed: false, userId: 2 },
  { id: 3, title: 'Third task', completed: true, userId: 2 },
  { id: 4, title: 'Fourth task', completed: false, userId: 3 },
];
const expected = {
  'Company A': {
    'Valmiit työt': ['1. First task -Anna', '3. Third task -Matti'],
    'Keskeneräiset työt': ['2. Second task -Matti'],
  },
  'Company B': {
    'Valmiit työt': [],
    'Keskeneräiset työt': ['4. Fourth task -Liisa'],
  },
};

function runWithData(inputUsers: User[], inputTasks: Task[]): unknown {
  const directory = mkdtempSync(path.join(tmpdir(), 'task-grouping-'));
  try {
    writeFileSync(path.join(directory, 'users.json'), JSON.stringify(inputUsers));
    writeFileSync(path.join(directory, 'tasks.json'), JSON.stringify(inputTasks));
    return JSON.parse(
      execFileSync(process.execPath, [program], {
        cwd: directory,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'], // Capture stderr separately
      })
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe('task formatting and grouping', () => {
  it('formats the task ID, title and user name exactly', () => {
    assert.strictEqual(formatTaskString(tasks[0], 'Anna'), '1. First task -Anna');
  });

  it('groups all users by company and separates task statuses', () => {
    assert.deepStrictEqual(groupTasksByCompany(users, tasks), expected);
  });

  it('keeps both categories for a company with no tasks', () => {
    assert.deepStrictEqual(groupTasksByCompany([users[0]], []), {
      'Company A': { 'Valmiit työt': [], 'Keskeneräiset työt': [] },
    });
  });

  it('returns an empty object when there are no users or tasks', () => {
    assert.deepStrictEqual(groupTasksByCompany([], []), {});
  });

  it('rejects tasks whose user does not exist', () => {
    assert.throws(
      () => groupTasksByCompany(users, [{ id: 99, title: 'Orphan', completed: false, userId: 42 }]),
      /Task 99: user 42 not found/
    );
  });

  it('sorts tasks by ID within each company', () => {
    // Tasks provided in non-sequential order
    const unorderedTasks: Task[] = [
      { id: 5, title: 'Fifth', completed: true, userId: 1 },
      { id: 2, title: 'Second', completed: true, userId: 1 },
      { id: 8, title: 'Eighth', completed: false, userId: 1 },
      { id: 1, title: 'First', completed: true, userId: 1 },
    ];
    const result = groupTasksByCompany(users, unorderedTasks);
    // Completed tasks should be sorted by ID: 1, 2, 5
    assert.deepStrictEqual(result['Company A']['Valmiit työt'], [
      '1. First -Anna',
      '2. Second -Anna',
      '5. Fifth -Anna',
    ]);
    // Incomplete tasks should be sorted by ID: 8
    assert.deepStrictEqual(result['Company A']['Keskeneräiset työt'], ['8. Eighth -Anna']);
  });

  it('sorts tasks by ID across multiple users in the same company', () => {
    const mixedTasks: Task[] = [
      { id: 10, title: 'Tenth', completed: true, userId: 2 },
      { id: 3, title: 'Third', completed: true, userId: 1 },
      { id: 7, title: 'Seventh', completed: true, userId: 2 },
      { id: 1, title: 'First', completed: true, userId: 1 },
    ];
    const result = groupTasksByCompany(users, mixedTasks);
    // All completed tasks in Company A should be sorted by ID: 1, 3, 7, 10
    assert.deepStrictEqual(result['Company A']['Valmiit työt'], [
      '1. First -Anna',
      '3. Third -Anna',
      '7. Seventh -Matti',
      '10. Tenth -Matti',
    ]);
  });
});

describe('console application', () => {
  it('prints the requested JSON structure', () => {
    assert.deepStrictEqual(runWithData(users, tasks), [expected]);
  });

  it('accepts and ignores unused user fields', () => {
    const userWithUnusedFields = { ...users[0], email: 123, address: null };
    assert.deepStrictEqual(runWithData([userWithUnusedFields], [tasks[0]]), [
      {
        'Company A': { 'Valmiit työt': ['1. First task -Anna'], 'Keskeneräiset työt': [] },
      },
    ]);
  });

  it('does not handle __proto__ as a special company name (known limitation)', () => {
    const result = runWithData([{ ...users[0], company: { name: '__proto__' } }], [tasks[0]]);
    // Note: Due to JavaScript's prototype chain, __proto__ is not stored as a regular property.
    // This is a known limitation when using plain objects. If this were required, we would need
    // Object.defineProperty() or Map instead of a plain object.
    assert.deepStrictEqual(result, [{}]);
  });

  it('includes every supplied task under its company and status', () => {
    const inputUsers: User[] = JSON.parse(readFileSync(path.join(__dirname, '..', 'users.json'), 'utf8'));
    const inputTasks: Task[] = JSON.parse(readFileSync(path.join(__dirname, '..', 'tasks.json'), 'utf8'));
    const result: Record<string, { 'Valmiit työt': string[]; 'Keskeneräiset työt': string[] }> = {};
    for (const user of inputUsers) {
      result[user.company.name] = { 'Valmiit työt': [], 'Keskeneräiset työt': [] };
    }
    for (const task of inputTasks) {
      const user = inputUsers.find((candidate) => candidate.id === task.userId);
      assert.ok(user, `User ${task.userId} not found`);
      const status = task.completed ? 'Valmiit työt' : 'Keskeneräiset työt';
      result[user.company.name][status].push(`${task.id}. ${task.title} -${user.name}`);
    }
    assert.deepStrictEqual(runWithData(inputUsers, inputTasks), [result]);
  });

  it('fails when an input file is missing', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'task-grouping-'));
    try {
      const result = spawnSync(process.execPath, [program], { cwd: directory, encoding: 'utf8' });
      assert.ifError(result.error);
      assert.notStrictEqual(result.status, 0);
      assert.match(result.stderr, /tasks\.json/);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('identifies a file containing invalid JSON', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'task-grouping-'));
    try {
      writeFileSync(path.join(directory, 'tasks.json'), '{');
      const result = spawnSync(process.execPath, [program], { cwd: directory, encoding: 'utf8' });
      assert.ifError(result.error);
      assert.notStrictEqual(result.status, 0);
      assert.strictEqual(result.stdout, '');
      assert.match(result.stderr, /tasks\.json: invalid JSON/);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  const invalidCases: { name: string; inputUsers: unknown; inputTasks: unknown; error: RegExp }[] = [
    {
      name: 'non-array tasks',
      inputUsers: users,
      inputTasks: {},
      error: /tasks\.json: expected an array/,
    },
    {
      name: 'null tasks',
      inputUsers: users,
      inputTasks: null,
      error: /tasks\.json: expected an array/,
    },
    {
      name: 'non-array users',
      inputUsers: null,
      inputTasks: tasks,
      error: /users\.json: expected an array/,
    },
    {
      name: 'invalid task',
      inputUsers: users,
      inputTasks: [null],
      error: /tasks\.json\[0\]: expected an object/,
    },
    {
      name: 'invalid task id',
      inputUsers: users,
      inputTasks: [{ ...tasks[0], id: 1.5 }],
      error: /tasks\.json\[0\]\.id: expected a safe integer/,
    },
    {
      name: 'invalid user id on task',
      inputUsers: users,
      inputTasks: [{ ...tasks[0], userId: '1' }],
      error: /tasks\.json\[0\]\.userId: expected a safe integer/,
    },
    {
      name: 'missing user id on task',
      inputUsers: users,
      inputTasks: [{ ...tasks[0], userId: undefined }],
      error: /tasks\.json\[0\]\.userId: expected a safe integer/,
    },
    {
      name: 'invalid title',
      inputUsers: users,
      inputTasks: [{ ...tasks[0], title: null }],
      error: /tasks\.json\[0\]\.title: expected a string/,
    },
    {
      name: 'invalid status',
      inputUsers: users,
      inputTasks: [{ ...tasks[0], completed: 'false' }],
      error: /tasks\.json\[0\]\.completed: expected a boolean/,
    },
    {
      name: 'missing status',
      inputUsers: users,
      inputTasks: [{ ...tasks[0], completed: undefined }],
      error: /tasks\.json\[0\]\.completed: expected a boolean/,
    },
    {
      name: 'invalid user',
      inputUsers: [null],
      inputTasks: [],
      error: /users\.json\[0\]: expected an object/,
    },
    {
      name: 'invalid user id',
      inputUsers: [{ ...users[0], id: '1' }],
      inputTasks: [],
      error: /users\.json\[0\]\.id: expected a safe integer/,
    },
    {
      name: 'invalid user name',
      inputUsers: [{ ...users[0], name: null }],
      inputTasks: [],
      error: /users\.json\[0\]\.name: expected a string/,
    },
    {
      name: 'missing company',
      inputUsers: [{ id: 1, name: 'Anna' }],
      inputTasks: [],
      error: /users\.json\[0\]\.company: expected an object/,
    },
    {
      name: 'null company',
      inputUsers: [{ ...users[0], company: null }],
      inputTasks: [],
      error: /users\.json\[0\]\.company: expected an object/,
    },
    {
      name: 'missing company name',
      inputUsers: [{ ...users[0], company: {} }],
      inputTasks: [],
      error: /users\.json\[0\]\.company\.name: expected a string/,
    },
    {
      name: 'invalid company name',
      inputUsers: [{ ...users[0], company: { name: 123 } }],
      inputTasks: [],
      error: /users\.json\[0\]\.company\.name: expected a string/,
    },
    {
      name: 'duplicate task id',
      inputUsers: users,
      inputTasks: [tasks[0], tasks[0]],
      error: /tasks\.json\[1\]\.id: duplicate id 1/,
    },
    {
      name: 'duplicate user id',
      inputUsers: [users[0], users[0]],
      inputTasks: [],
      error: /users\.json\[1\]\.id: duplicate id 1/,
    },
    {
      name: 'unknown user',
      inputUsers: users,
      inputTasks: [{ ...tasks[0], userId: 42 }],
      error: /Task 1: user 42 not found/,
    },
  ];

  for (const { name, inputUsers, inputTasks, error } of invalidCases) {
    it(`rejects ${name} without printing a result`, () => {
      const directory = mkdtempSync(path.join(tmpdir(), 'task-grouping-'));
      try {
        writeFileSync(path.join(directory, 'users.json'), JSON.stringify(inputUsers));
        writeFileSync(path.join(directory, 'tasks.json'), JSON.stringify(inputTasks));
        const result = spawnSync(process.execPath, [program], { cwd: directory, encoding: 'utf8' });
        assert.ifError(result.error);
        assert.notStrictEqual(result.status, 0);
        assert.strictEqual(result.stdout, '');
        assert.match(result.stderr, error);
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    });
  }
});
