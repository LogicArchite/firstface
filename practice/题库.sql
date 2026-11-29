-- ============================================================
--  SQL 练习题库（SQLite）
--  打开方式：双击 练习SQL.bat → 切到「执行 SQL」标签 → 复制下面语句运行
-- ============================================================

-- ---------- 现有表结构 ----------
-- students(id, name, gender, class_name, birth_date)
-- courses (id, name, credit, teacher)
-- scores  (id, student_id, course_id, score, exam_date)
--   ↑ scores.student_id 外键 → students.id
--   ↑ scores.course_id  外键 → courses.id
--   ↑ (student_id, course_id) 唯一

-- ============================================================
-- 一、基础查询
-- ============================================================

-- 1. 查看所有学生
SELECT * FROM students;

-- 2. 只查姓名和班级
SELECT name, class_name FROM students;

-- 3. 查女生
SELECT * FROM students WHERE gender = '女';

-- 4. 按出生日期排序（从大到小）
SELECT name, birth_date FROM students ORDER BY birth_date DESC;

-- 5. 查成绩在 90 分以上的记录
SELECT * FROM scores WHERE score >= 90;

-- ============================================================
-- 二、聚合与分组
-- ============================================================

-- 6. 学生总数
SELECT COUNT(*) AS 学生人数 FROM students;

-- 7. 每门课的平均分、最高分、最低分
SELECT course_id,
       ROUND(AVG(score), 1) AS 平均分,
       MAX(score)           AS 最高分,
       MIN(score)           AS 最低分,
       COUNT(*)             AS 选课人数
FROM scores
GROUP BY course_id;

-- 8. 平均分低于 75 的课程
SELECT course_id, ROUND(AVG(score), 1) AS 平均分
FROM scores
GROUP BY course_id
HAVING AVG(score) < 75;

-- 9. 每个班级的人数
SELECT class_name, COUNT(*) AS 人数
FROM students
GROUP BY class_name;

-- ============================================================
-- 三、连接查询
-- ============================================================

-- 10. 成绩单：学生姓名 + 课程名 + 分数
SELECT s.name AS 姓名, c.name AS 课程, sc.score AS 分数
FROM scores sc
JOIN students s ON s.id = sc.student_id
JOIN courses  c ON c.id = sc.course_id
ORDER BY s.name, c.name;

-- 11. 每个学生总分与平均分（按总分降序）
SELECT s.name AS 姓名,
       COUNT(*)          AS 科目数,
       SUM(sc.score)     AS 总分,
       ROUND(AVG(sc.score), 1) AS 平均分
FROM scores sc
JOIN students s ON s.id = sc.student_id
GROUP BY s.id, s.name
ORDER BY 总分 DESC;

-- 12. 一门课都没选的学生（左连接找 NULL）
SELECT s.name
FROM students s
LEFT JOIN scores sc ON sc.student_id = s.id
WHERE sc.id IS NULL;

-- 13. 不及格（<60）的学生及课程
SELECT s.name AS 姓名, c.name AS 课程, sc.score AS 分数
FROM scores sc
JOIN students s ON s.id = sc.student_id
JOIN courses  c ON c.id = sc.course_id
WHERE sc.score < 60
ORDER BY sc.score;

-- ============================================================
-- 四、子查询
-- ============================================================

-- 14. 分数高于全校平均分的学生
SELECT s.name, sc.score
FROM scores sc
JOIN students s ON s.id = sc.student_id
WHERE sc.score > (SELECT AVG(score) FROM scores)
ORDER BY sc.score DESC;

-- 15. 每门课的最高分是谁
SELECT c.name AS 课程, s.name AS 姓名, sc.score
FROM scores sc
JOIN students s ON s.id = sc.student_id
JOIN courses  c ON c.id = sc.course_id
WHERE sc.score = (
  SELECT MAX(score) FROM scores x WHERE x.course_id = sc.course_id
)
ORDER BY c.name;

-- ============================================================
-- 五、增删改（练习时随便改，改坏了可以删库重来）
-- ============================================================

-- 16. 新增一个学生
INSERT INTO students (name, gender, class_name, birth_date)
VALUES ('测试同学', '男', '计算机网络2502', '2006-05-05');

-- 17. 给这个学生加一条成绩
INSERT INTO scores (student_id, course_id, score, exam_date)
VALUES ((SELECT MAX(id) FROM students), 1, 85, '2026-07-01');

-- 18. 修改分数
UPDATE scores SET score = 90
WHERE student_id = (SELECT MAX(id) FROM students) AND course_id = 1;

-- 19. 删除这个测试学生（外键 ON DELETE CASCADE 会连带删掉他的成绩）
DELETE FROM students WHERE name = '测试同学';

-- 20. 验证级联删除是否生效
SELECT COUNT(*) AS 剩余成绩 FROM scores
WHERE student_id NOT IN (SELECT id FROM students);

-- ============================================================
-- 六、建表练习
-- ============================================================

-- 21. 新建一张表
CREATE TABLE IF NOT EXISTS teachers (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  name     TEXT NOT NULL,
  title    TEXT,
  phone    TEXT UNIQUE,
  hired_at TEXT
);

-- 22. 加字段
ALTER TABLE teachers ADD COLUMN dept TEXT;

-- 23. 加索引
CREATE INDEX IF NOT EXISTS ix_teachers_name ON teachers(name);

-- 24. 插入数据
INSERT INTO teachers (name, title, phone, hired_at, dept)
VALUES ('王老师', '讲师', '13800000001', '2020-09-01', '计算机系');

-- 25. 查看表结构
PRAGMA table_info(teachers);

-- 26. 删除练习表
DROP TABLE IF EXISTS teachers;

-- ============================================================
-- 七、进阶：视图与约束
-- ============================================================

-- 27. 建视图（把常用查询存起来）
CREATE VIEW IF NOT EXISTS v_score_detail AS
SELECT s.name AS 姓名, c.name AS 课程, sc.score AS 分数
FROM scores sc
JOIN students s ON s.id = sc.student_id
JOIN courses  c ON c.id = sc.course_id;

SELECT * FROM v_score_detail WHERE 分数 >= 90;

-- 28. 删除视图
DROP VIEW IF EXISTS v_score_detail;

-- ============================================================
-- 提示：SQLite 与 SQL Server 的语法差异
-- ============================================================
-- SQL Server: SELECT TOP 10 * FROM students   → SQLite: LIMIT 10
-- SQL Server: GETDATE()                       → SQLite: datetime('now')
-- SQL Server: ISNULL(x, 0)                    → SQLite: IFNULL(x, 0)
-- SQL Server: NVARCHAR/VARCHAR(50)            → SQLite: TEXT
-- SQL Server: IDENTITY(1,1)                   → SQLite: AUTOINCREMENT
