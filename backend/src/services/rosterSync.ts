import bcrypt from 'bcrypt';
import ExcelJS from 'exceljs';
import db from '../utils/db';

export type RosterStudent = { studentId: string; name: string };
export type RosterSyncResult = { total: number; created: number; updated: number; dryRun: boolean };

export const normalizeRosterRows = (rows: unknown[][]): RosterStudent[] => {
  const seen = new Set<string>();
  return rows.map(([rawId, rawName], index) => {
    const studentId = String(rawId ?? '').trim();
    const name = String(rawName ?? '').trim();
    if (!studentId || !name) throw new Error(`名单第 ${index + 2} 行缺少学号或姓名`);
    if (seen.has(studentId)) throw new Error(`名单存在重复学号: ${studentId}`);
    seen.add(studentId);
    return { studentId, name };
  });
};

export const readRosterWorkbook = async (filePath: string): Promise<RosterStudent[]> => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('名单工作簿没有工作表');
  if (String(sheet.getCell(1, 1).value ?? '').trim() !== '学号' ||
      String(sheet.getCell(1, 2).value ?? '').trim() !== '姓名') {
    throw new Error('名单首行必须为“学号、姓名”');
  }
  const rows: unknown[][] = [];
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const id = sheet.getCell(rowNumber, 1).value;
    const name = sheet.getCell(rowNumber, 2).value;
    if (id == null && name == null) continue;
    rows.push([id, name]);
  }
  return normalizeRosterRows(rows);
};

export const syncRoster = async (
  students: RosterStudent[],
  dryRun = true
): Promise<RosterSyncResult> => {
  const connection = await db.pool.getConnection();
  let created = 0;
  let updated = 0;
  try {
    await connection.beginTransaction();
    const passwordHash = dryRun
      ? ''
      : await bcrypt.hash('123456', Number(process.env.BCRYPT_ROUNDS || 10));
    for (const student of students) {
      const [rows]: any = await connection.query(
        'SELECT id FROM users WHERE student_id = ? FOR UPDATE',
        [student.studentId]
      );
      if (rows[0]) {
        updated += 1;
        if (!dryRun) {
          await connection.query(
            `UPDATE users SET name = ?, password = ?, role = 'student', status = 'active',
               must_change_password = FALSE, token_version = token_version + 1,
               password_changed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [student.name, passwordHash, rows[0].id]
          );
        }
      } else {
        created += 1;
        if (!dryRun) {
          await connection.query(
            `INSERT INTO users
               (student_id, password, name, role, status, must_change_password, password_changed_at)
             VALUES (?, ?, ?, 'student', 'active', FALSE, CURRENT_TIMESTAMP)`,
            [student.studentId, passwordHash, student.name]
          );
        }
      }
    }
    if (dryRun) await connection.rollback();
    else await connection.commit();
    return { total: students.length, created, updated, dryRun };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};
