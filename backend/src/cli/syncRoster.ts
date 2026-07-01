import db from '../utils/db';
import { readRosterWorkbook, syncRoster } from '../services/rosterSync';

const readArg = (name: string) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
};

const run = async () => {
  const filePath = readArg('--file');
  if (!filePath) throw new Error('请使用 --file <名单.xlsx> 指定名单文件');
  const students = await readRosterWorkbook(filePath);
  const result = await syncRoster(students, !process.argv.includes('--apply'));
  const mode = result.dryRun ? '预览' : '已执行';
  console.log(`${mode}: total=${result.total} created=${result.created} updated=${result.updated}`);
  const target = students.find((student) => student.studentId === '122752023048');
  if (target) console.log(`核对: ${target.studentId} ${target.name}`);
};

run()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : '名单同步失败');
    process.exitCode = 1;
  })
  .finally(() => db.close());
