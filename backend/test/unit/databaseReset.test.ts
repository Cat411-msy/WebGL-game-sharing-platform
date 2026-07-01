import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getConnectionMock } = vi.hoisted(() => ({
  getConnectionMock: vi.fn(),
}));

vi.mock('../../src/utils/db', () => ({
  default: {
    pool: {
      getConnection: getConnectionMock,
    },
  },
}));

import { resetDatabase } from '../setup/database';

type MockConnection = {
  query: ReturnType<typeof vi.fn>;
  release: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
};

const createConnection = (): MockConnection => ({
  query: vi.fn(),
  release: vi.fn(),
  destroy: vi.fn(),
});

describe('resetDatabase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects when connected database is not game_review_test and never runs destructive queries', async () => {
    const connection = createConnection();
    connection.query.mockResolvedValueOnce([[{ database_name: 'game_review' }]]);
    getConnectionMock.mockResolvedValueOnce(connection);

    await expect(resetDatabase()).rejects.toThrow(/game_review_test/);

    expect(connection.query).toHaveBeenCalledTimes(1);
    expect(connection.query).toHaveBeenCalledWith('SELECT DATABASE() AS database_name');
    expect(connection.query).not.toHaveBeenCalledWith('SET FOREIGN_KEY_CHECKS = 0');
    expect(connection.query).not.toHaveBeenCalledWith('SET FOREIGN_KEY_CHECKS = 1');
    expect(connection.query).not.toHaveBeenCalledWith(expect.stringMatching(/^TRUNCATE TABLE/));
    expect(connection.release).toHaveBeenCalledTimes(1);
    expect(connection.destroy).not.toHaveBeenCalled();
  });

  it('restores foreign key checks and releases the connection when truncate fails', async () => {
    const connection = createConnection();
    const truncateError = new Error('truncate failed');

    connection.query.mockImplementation(async (sql: string) => {
      if (sql === 'SELECT DATABASE() AS database_name') {
        return [[{ database_name: 'game_review_test' }]];
      }

      if (sql === 'SET FOREIGN_KEY_CHECKS = 0') {
        return [{}];
      }

      if (/^TRUNCATE TABLE/.test(sql)) {
        throw truncateError;
      }

      if (sql === 'SET FOREIGN_KEY_CHECKS = 1') {
        return [{}];
      }

      throw new Error(`Unexpected query: ${sql}`);
    });

    getConnectionMock.mockResolvedValueOnce(connection);

    await expect(resetDatabase()).rejects.toThrow(truncateError);

    expect(connection.query).toHaveBeenCalledWith('SET FOREIGN_KEY_CHECKS = 1');
    expect(connection.release).toHaveBeenCalledTimes(1);
    expect(connection.destroy).not.toHaveBeenCalled();
  });

  it('destroys the connection instead of releasing it when foreign key recovery fails', async () => {
    const connection = createConnection();
    const truncateError = new Error('truncate failed');
    const restoreError = new Error('restore failed');

    connection.query.mockImplementation(async (sql: string) => {
      if (sql === 'SELECT DATABASE() AS database_name') {
        return [[{ database_name: 'game_review_test' }]];
      }

      if (sql === 'SET FOREIGN_KEY_CHECKS = 0') {
        return [{}];
      }

      if (/^TRUNCATE TABLE/.test(sql)) {
        throw truncateError;
      }

      if (sql === 'SET FOREIGN_KEY_CHECKS = 1') {
        throw restoreError;
      }

      throw new Error(`Unexpected query: ${sql}`);
    });

    getConnectionMock.mockResolvedValueOnce(connection);

    await expect(resetDatabase()).rejects.toThrow();

    expect(connection.query).toHaveBeenCalledWith('SET FOREIGN_KEY_CHECKS = 1');
    expect(connection.destroy).toHaveBeenCalledTimes(1);
    expect(connection.release).not.toHaveBeenCalled();
  });
});
