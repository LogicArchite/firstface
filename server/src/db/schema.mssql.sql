-- 作业提交系统 · SQL Server 结构
-- 时间统一以 'YYYY-MM-DD HH:mm:ss' 字符串写入 DATETIME2(0)，避免驱动时区差异

IF OBJECT_ID(N'dbo.users', N'U') IS NULL
CREATE TABLE dbo.users (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_users PRIMARY KEY,
  role NVARCHAR(16) NOT NULL,
  name NVARCHAR(64) NOT NULL,
  email NVARCHAR(180) NULL,
  phone NVARCHAR(32) NULL,
  student_no NVARCHAR(32) NULL,
  password_hash NVARCHAR(120) NOT NULL,
  status NVARCHAR(16) NOT NULL CONSTRAINT df_users_status DEFAULT N'pending',
  reject_reason NVARCHAR(255) NULL,
  wechat_openid NVARCHAR(64) NULL,
  failed_attempts INT NOT NULL CONSTRAINT df_users_failed DEFAULT 0,
  locked_until DATETIME2(0) NULL,
  last_login_at DATETIME2(0) NULL,
  created_at DATETIME2(0) NOT NULL,
  updated_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.users') AND name = N'ux_users_email')
CREATE UNIQUE INDEX ux_users_email ON dbo.users(email) WHERE email IS NOT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.users') AND name = N'ux_users_phone')
CREATE UNIQUE INDEX ux_users_phone ON dbo.users(phone) WHERE phone IS NOT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.users') AND name = N'ux_users_student_no')
CREATE UNIQUE INDEX ux_users_student_no ON dbo.users(student_no) WHERE student_no IS NOT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.users') AND name = N'ux_users_wechat')
CREATE UNIQUE INDEX ux_users_wechat ON dbo.users(wechat_openid) WHERE wechat_openid IS NOT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.users') AND name = N'ix_users_role_status')
CREATE INDEX ix_users_role_status ON dbo.users(role, status);

IF OBJECT_ID(N'dbo.courses', N'U') IS NULL
CREATE TABLE dbo.courses (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_courses PRIMARY KEY,
  code NVARCHAR(32) NOT NULL,
  name NVARCHAR(128) NOT NULL,
  subject NVARCHAR(64) NOT NULL CONSTRAINT df_courses_subject DEFAULT N'',
  term NVARCHAR(32) NOT NULL CONSTRAINT df_courses_term DEFAULT N'',
  archived BIT NOT NULL CONSTRAINT df_courses_archived DEFAULT 0,
  created_by INT NULL,
  created_at DATETIME2(0) NOT NULL,
  updated_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.courses') AND name = N'ux_courses_code')
CREATE UNIQUE INDEX ux_courses_code ON dbo.courses(code);

IF OBJECT_ID(N'dbo.classes', N'U') IS NULL
CREATE TABLE dbo.classes (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_classes PRIMARY KEY,
  course_id INT NOT NULL,
  name NVARCHAR(64) NOT NULL,
  created_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.classes') AND name = N'ux_classes_course_name')
CREATE UNIQUE INDEX ux_classes_course_name ON dbo.classes(course_id, name);

IF OBJECT_ID(N'dbo.course_teachers', N'U') IS NULL
CREATE TABLE dbo.course_teachers (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_course_teachers PRIMARY KEY,
  course_id INT NOT NULL,
  teacher_id INT NOT NULL,
  created_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.course_teachers') AND name = N'ux_course_teacher')
CREATE UNIQUE INDEX ux_course_teacher ON dbo.course_teachers(course_id, teacher_id);

IF OBJECT_ID(N'dbo.class_members', N'U') IS NULL
CREATE TABLE dbo.class_members (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_class_members PRIMARY KEY,
  class_id INT NOT NULL,
  student_id INT NOT NULL,
  created_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.class_members') AND name = N'ux_class_student')
CREATE UNIQUE INDEX ux_class_student ON dbo.class_members(class_id, student_id);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.class_members') AND name = N'ix_cm_student')
CREATE INDEX ix_cm_student ON dbo.class_members(student_id);

IF OBJECT_ID(N'dbo.tasks', N'U') IS NULL
CREATE TABLE dbo.tasks (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_tasks PRIMARY KEY,
  course_id INT NOT NULL,
  class_id INT NULL,
  teacher_id INT NOT NULL,
  title NVARCHAR(160) NOT NULL,
  description NVARCHAR(MAX) NULL,
  allowed_types NVARCHAR(64) NOT NULL CONSTRAINT df_tasks_types DEFAULT N'file,image,video',
  max_size_mb INT NOT NULL CONSTRAINT df_tasks_size DEFAULT 200,
  deadline DATETIME2(0) NULL,
  note_required BIT NOT NULL CONSTRAINT df_tasks_note DEFAULT 0,
  allow_late BIT NOT NULL CONSTRAINT df_tasks_late DEFAULT 0,
  status NVARCHAR(16) NOT NULL CONSTRAINT df_tasks_status DEFAULT N'open',
  created_at DATETIME2(0) NOT NULL,
  updated_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tasks') AND name = N'ix_tasks_course')
CREATE INDEX ix_tasks_course ON dbo.tasks(course_id);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.tasks') AND name = N'ix_tasks_teacher')
CREATE INDEX ix_tasks_teacher ON dbo.tasks(teacher_id);

IF OBJECT_ID(N'dbo.collect_tokens', N'U') IS NULL
CREATE TABLE dbo.collect_tokens (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_collect_tokens PRIMARY KEY,
  token CHAR(40) NOT NULL,
  task_id INT NOT NULL,
  created_by INT NOT NULL,
  expires_at DATETIME2(0) NOT NULL,
  max_submits INT NOT NULL CONSTRAINT df_tokens_max DEFAULT 0,
  used_count INT NOT NULL CONSTRAINT df_tokens_used DEFAULT 0,
  revoked BIT NOT NULL CONSTRAINT df_tokens_revoked DEFAULT 0,
  created_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.collect_tokens') AND name = N'ux_tokens_token')
CREATE UNIQUE INDEX ux_tokens_token ON dbo.collect_tokens(token);

IF OBJECT_ID(N'dbo.uploads', N'U') IS NULL
CREATE TABLE dbo.uploads (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_uploads PRIMARY KEY,
  uid CHAR(32) NOT NULL,
  owner_id INT NULL,
  task_id INT NULL,
  filename NVARCHAR(255) NOT NULL,
  mime NVARCHAR(120) NOT NULL,
  size BIGINT NOT NULL,
  sha256 CHAR(64) NULL,
  chunk_size INT NOT NULL,
  total_chunks INT NOT NULL,
  received_chunks INT NOT NULL CONSTRAINT df_uploads_recv DEFAULT 0,
  status NVARCHAR(16) NOT NULL CONSTRAINT df_uploads_status DEFAULT N'open',
  file_id INT NULL,
  created_at DATETIME2(0) NOT NULL,
  updated_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.uploads') AND name = N'ux_uploads_uid')
CREATE UNIQUE INDEX ux_uploads_uid ON dbo.uploads(uid);

IF OBJECT_ID(N'dbo.files', N'U') IS NULL
CREATE TABLE dbo.files (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_files PRIMARY KEY,
  owner_id INT NULL,
  original_name NVARCHAR(255) NOT NULL,
  stored_name CHAR(70) NOT NULL,
  mime NVARCHAR(120) NOT NULL,
  size BIGINT NOT NULL,
  sha256 CHAR(64) NOT NULL,
  kind NVARCHAR(16) NOT NULL CONSTRAINT df_files_kind DEFAULT N'file',
  source NVARCHAR(16) NOT NULL CONSTRAINT df_files_source DEFAULT N'web',
  created_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.files') AND name = N'ix_files_sha')
CREATE INDEX ix_files_sha ON dbo.files(sha256);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.files') AND name = N'ix_files_owner')
CREATE INDEX ix_files_owner ON dbo.files(owner_id);

IF OBJECT_ID(N'dbo.submissions', N'U') IS NULL
CREATE TABLE dbo.submissions (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_submissions PRIMARY KEY,
  task_id INT NOT NULL,
  student_id INT NOT NULL,
  status NVARCHAR(16) NOT NULL CONSTRAINT df_submissions_status DEFAULT N'submitted',
  current_version INT NOT NULL CONSTRAINT df_submissions_version DEFAULT 1,
  is_late BIT NOT NULL CONSTRAINT df_submissions_late DEFAULT 0,
  submitted_at DATETIME2(0) NOT NULL,
  viewed_at DATETIME2(0) NULL,
  returned_at DATETIME2(0) NULL,
  graded_at DATETIME2(0) NULL,
  grade NVARCHAR(16) NULL,
  comment NVARCHAR(MAX) NULL,
  return_reason NVARCHAR(MAX) NULL,
  is_featured BIT NOT NULL CONSTRAINT df_submissions_featured DEFAULT 0,
  featured_at DATETIME2(0) NULL,
  updated_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.submissions') AND name = N'ux_submission_task_student')
CREATE UNIQUE INDEX ux_submission_task_student ON dbo.submissions(task_id, student_id);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.submissions') AND name = N'ix_submissions_student')
CREATE INDEX ix_submissions_student ON dbo.submissions(student_id);

IF OBJECT_ID(N'dbo.submission_versions', N'U') IS NULL
CREATE TABLE dbo.submission_versions (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_submission_versions PRIMARY KEY,
  submission_id INT NOT NULL,
  version_no INT NOT NULL,
  note NVARCHAR(MAX) NULL,
  is_late BIT NOT NULL CONSTRAINT df_versions_late DEFAULT 0,
  source NVARCHAR(16) NOT NULL CONSTRAINT df_versions_source DEFAULT N'web',
  ip NVARCHAR(64) NULL,
  created_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.submission_versions') AND name = N'ux_version')
CREATE UNIQUE INDEX ux_version ON dbo.submission_versions(submission_id, version_no);

IF OBJECT_ID(N'dbo.submission_files', N'U') IS NULL
CREATE TABLE dbo.submission_files (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_submission_files PRIMARY KEY,
  version_id INT NOT NULL,
  file_id INT NOT NULL,
  sort INT NOT NULL CONSTRAINT df_sf_sort DEFAULT 0
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.submission_files') AND name = N'ix_sf_version')
CREATE INDEX ix_sf_version ON dbo.submission_files(version_id);

IF OBJECT_ID(N'dbo.conversations', N'U') IS NULL
CREATE TABLE dbo.conversations (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_conversations PRIMARY KEY,
  student_id INT NOT NULL,
  teacher_id INT NOT NULL,
  course_id INT NULL,
  last_message_at DATETIME2(0) NULL,
  created_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.conversations') AND name = N'ux_conversation_pair')
CREATE UNIQUE INDEX ux_conversation_pair ON dbo.conversations(student_id, teacher_id);

IF OBJECT_ID(N'dbo.messages', N'U') IS NULL
CREATE TABLE dbo.messages (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_messages PRIMARY KEY,
  conversation_id INT NOT NULL,
  sender_id INT NOT NULL,
  body NVARCHAR(MAX) NOT NULL,
  created_at DATETIME2(0) NOT NULL,
  read_at DATETIME2(0) NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.messages') AND name = N'ix_messages_conv')
CREATE INDEX ix_messages_conv ON dbo.messages(conversation_id, id);

IF OBJECT_ID(N'dbo.message_files', N'U') IS NULL
CREATE TABLE dbo.message_files (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_message_files PRIMARY KEY,
  message_id INT NOT NULL,
  file_id INT NOT NULL
);

IF OBJECT_ID(N'dbo.notifications', N'U') IS NULL
CREATE TABLE dbo.notifications (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_notifications PRIMARY KEY,
  user_id INT NOT NULL,
  type NVARCHAR(32) NOT NULL,
  title NVARCHAR(190) NOT NULL,
  body NVARCHAR(500) NULL,
  link NVARCHAR(255) NULL,
  read_at DATETIME2(0) NULL,
  created_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.notifications') AND name = N'ix_notifications_user')
CREATE INDEX ix_notifications_user ON dbo.notifications(user_id, id);

IF OBJECT_ID(N'dbo.login_logs', N'U') IS NULL
CREATE TABLE dbo.login_logs (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_login_logs PRIMARY KEY,
  user_id INT NULL,
  identifier NVARCHAR(180) NOT NULL,
  role NVARCHAR(16) NULL,
  ip NVARCHAR(64) NULL,
  user_agent NVARCHAR(255) NULL,
  success BIT NOT NULL,
  reason NVARCHAR(190) NULL,
  created_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.login_logs') AND name = N'ix_login_created')
CREATE INDEX ix_login_created ON dbo.login_logs(created_at);

IF OBJECT_ID(N'dbo.audit_logs', N'U') IS NULL
CREATE TABLE dbo.audit_logs (
  id INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_audit_logs PRIMARY KEY,
  actor_id INT NULL,
  actor_role NVARCHAR(16) NULL,
  action NVARCHAR(48) NOT NULL,
  target_type NVARCHAR(32) NULL,
  target_id INT NULL,
  detail NVARCHAR(MAX) NULL,
  ip NVARCHAR(64) NULL,
  created_at DATETIME2(0) NOT NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.audit_logs') AND name = N'ix_audit_created')
CREATE INDEX ix_audit_created ON dbo.audit_logs(created_at);
