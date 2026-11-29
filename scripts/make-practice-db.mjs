/** 创建独立的 SQL 练习数据库（含示例表和数据），不影响网站数据 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, 'practice');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'practice.sqlite');
if (fs.existsSync(file)) {
  console.log('练习库已存在，本次不覆盖:', file);
  process.exit(0);
}

const db = new DatabaseSync(file);
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE students (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL,
  gender    TEXT CHECK (gender IN ('男','女')),
  class_name TEXT NOT NULL,
  birth_date TEXT
);

CREATE TABLE courses (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  name   TEXT NOT NULL,
  credit REAL NOT NULL,
  teacher TEXT
);

CREATE TABLE scores (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course_id  INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  score      REAL,
  exam_date  TEXT,
  UNIQUE (student_id, course_id)
);

CREATE INDEX ix_scores_student ON scores(student_id);
CREATE INDEX ix_scores_course ON scores(course_id);
`);

const students = [
  ['张逸航', '男', '计算机网络2502', '2006-03-12'],
  ['左依晗', '女', '计算机网络2502', '2006-07-05'],
  ['李壮', '男', '计算机网络2502', '2005-11-21'],
  ['张晓彤', '女', '计算机网络2502', '2006-01-30'],
  ['任子豪', '男', '计算机网络2502', '2006-09-18'],
  ['王怡菲', '女', '计算机网络2502', '2005-12-02'],
  ['郭少增', '男', '计算机网络2502', '2006-04-27'],
  ['周丰磊', '男', '计算机网络2502', '2006-08-09'],
];
const courses = [
  ['数据库原理', 3.0, '王老师'],
  ['计算机网络', 3.5, '李老师'],
  ['Web 开发', 2.5, '张老师'],
  ['英语', 2.0, '刘老师'],
];
const scores = [
  [1, 1, 88], [1, 2, 76], [1, 3, 92], [1, 4, 65],
  [2, 1, 95], [2, 2, 89], [2, 3, 91],
  [3, 1, 58], [3, 2, 62], [3, 4, 71],
  [4, 1, 79], [4, 3, 85],
  [5, 2, 90], [5, 4, 88],
  [6, 1, 66], [6, 2, 73], [6, 3, 60],
  [7, 1, 100], [7, 2, 97], [7, 3, 99], [7, 4, 92],
  [8, 3, 55],
];

const insStudent = db.prepare('INSERT INTO students (name, gender, class_name, birth_date) VALUES (?, ?, ?, ?)');
for (const s of students) insStudent.run(...s);
const insCourse = db.prepare('INSERT INTO courses (name, credit, teacher) VALUES (?, ?, ?)');
for (const c of courses) insCourse.run(...c);
const insScore = db.prepare('INSERT INTO scores (student_id, course_id, score, exam_date) VALUES (?, ?, ?, ?)');
for (const [sid, cid, sc] of scores) insScore.run(sid, cid, sc, '2026-06-30');

console.log('练习库已创建:', file);
console.log('  students:', db.prepare('SELECT COUNT(*) c FROM students').get().c, '行');
console.log('  courses :', db.prepare('SELECT COUNT(*) c FROM courses').get().c, '行');
console.log('  scores  :', db.prepare('SELECT COUNT(*) c FROM scores').get().c, '行');
db.close();
