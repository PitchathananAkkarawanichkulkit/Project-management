-- ============================================================================
-- Project Hub — Microsoft SQL Server Schema (T-SQL)
-- Compatible with SQL Server 2019 / 2022 / Express / Developer / Azure SQL
-- ============================================================================

IF DB_ID(N'ProjectManagementPM') IS NULL
BEGIN
  CREATE DATABASE [ProjectManagementPM];
END
GO

USE [ProjectManagementPM];
GO

IF OBJECT_ID(N'dbo.projects', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.projects (
    id NVARCHAR(64) NOT NULL PRIMARY KEY,
    name NVARCHAR(400) NOT NULL,
    code NVARCHAR(64) NOT NULL,
    category NVARCHAR(64) NOT NULL DEFAULT N'general',
    phase NVARCHAR(128) NOT NULL DEFAULT N'',
    status NVARCHAR(32) NOT NULL DEFAULT N'active',
    description NVARCHAR(MAX) NOT NULL DEFAULT N'',
    client_name NVARCHAR(300) NOT NULL DEFAULT N'',
    target_go_live NVARCHAR(32) NOT NULL DEFAULT N'',
    tech_stack NVARCHAR(MAX) NOT NULL DEFAULT N'',
    custom_phases_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
    custom_fields_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
    automation_rules_json NVARCHAR(MAX) NOT NULL DEFAULT N'',
    webhook_url NVARCHAR(1000) NOT NULL DEFAULT N'',
    webhook_platform NVARCHAR(32) NOT NULL DEFAULT N'teams',
    team_members_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
    created_at NVARCHAR(64) NOT NULL,
    updated_at NVARCHAR(64) NOT NULL
  );
END
GO

IF OBJECT_ID(N'dbo.tasks', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.tasks (
    id NVARCHAR(64) NOT NULL PRIMARY KEY,
    project_id NVARCHAR(64) NOT NULL,
    title NVARCHAR(500) NOT NULL,
    description NVARCHAR(MAX) NOT NULL DEFAULT N'',
    phase NVARCHAR(128) NOT NULL DEFAULT N'',
    status NVARCHAR(32) NOT NULL DEFAULT N'todo',
    priority NVARCHAR(32) NOT NULL DEFAULT N'medium',
    owner NVARCHAR(200) NOT NULL DEFAULT N'',
    assignee NVARCHAR(200) NOT NULL DEFAULT N'',
    start_date NVARCHAR(32) NOT NULL DEFAULT N'',
    due_date NVARCHAR(32) NOT NULL DEFAULT N'',
    subtasks_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
    tags_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
    is_milestone BIT NOT NULL DEFAULT 0,
    depends_on_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
    sort_order INT NOT NULL DEFAULT 0,
    comments_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
    activities_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
    custom_fields_json NVARCHAR(MAX) NOT NULL DEFAULT N'{}',
    approval_status NVARCHAR(32) NOT NULL DEFAULT N'none',
    approval_by NVARCHAR(200) NOT NULL DEFAULT N'',
    approval_at NVARCHAR(64) NOT NULL DEFAULT N'',
    approval_note NVARCHAR(MAX) NOT NULL DEFAULT N'',
    attachments_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
    estimated_hours FLOAT NOT NULL DEFAULT 0,
    logged_minutes INT NOT NULL DEFAULT 0,
    timer_started_at NVARCHAR(64) NOT NULL DEFAULT N'',
    created_at NVARCHAR(64) NOT NULL,
    updated_at NVARCHAR(64) NOT NULL,
    CONSTRAINT FK_tasks_projects FOREIGN KEY (project_id) REFERENCES dbo.projects(id) ON DELETE CASCADE
  );
  CREATE INDEX IX_tasks_project_id ON dbo.tasks(project_id);
END
GO

IF OBJECT_ID(N'dbo.documents', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.documents (
    id NVARCHAR(64) NOT NULL PRIMARY KEY,
    project_id NVARCHAR(64) NOT NULL,
    title NVARCHAR(500) NOT NULL,
    category NVARCHAR(64) NOT NULL,
    status NVARCHAR(32) NOT NULL DEFAULT N'draft',
    content NVARCHAR(MAX) NOT NULL DEFAULT N'',
    tags_json NVARCHAR(MAX) NOT NULL DEFAULT N'[]',
    version INT NOT NULL DEFAULT 1,
    created_at NVARCHAR(64) NOT NULL,
    updated_at NVARCHAR(64) NOT NULL,
    CONSTRAINT FK_documents_projects FOREIGN KEY (project_id) REFERENCES dbo.projects(id) ON DELETE CASCADE
  );
  CREATE INDEX IX_documents_project_id ON dbo.documents(project_id);
END
GO

IF OBJECT_ID(N'dbo.guidelines', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.guidelines (
    id NVARCHAR(64) NOT NULL PRIMARY KEY,
    project_id NVARCHAR(64) NOT NULL,
    phase NVARCHAR(128) NOT NULL DEFAULT N'',
    group_name NVARCHAR(200) NOT NULL DEFAULT N'',
    title NVARCHAR(500) NOT NULL,
    description NVARCHAR(MAX) NOT NULL DEFAULT N'',
    why_it_matters NVARCHAR(MAX) NOT NULL DEFAULT N'',
    is_completed BIT NOT NULL DEFAULT 0,
    priority NVARCHAR(32) NOT NULL DEFAULT N'high',
    CONSTRAINT FK_guidelines_projects FOREIGN KEY (project_id) REFERENCES dbo.projects(id) ON DELETE CASCADE
  );
  CREATE INDEX IX_guidelines_project_id ON dbo.guidelines(project_id);
END
GO

IF OBJECT_ID(N'dbo.ai_messages', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.ai_messages (
    id NVARCHAR(64) NOT NULL PRIMARY KEY,
    project_id NVARCHAR(64) NOT NULL,
    role NVARCHAR(32) NOT NULL,
    content NVARCHAR(MAX) NOT NULL,
    action_type NVARCHAR(64) NOT NULL DEFAULT N'chat',
    created_at NVARCHAR(64) NOT NULL,
    CONSTRAINT FK_ai_messages_projects FOREIGN KEY (project_id) REFERENCES dbo.projects(id) ON DELETE CASCADE
  );
  CREATE INDEX IX_ai_messages_project_id ON dbo.ai_messages(project_id);
END
GO

IF OBJECT_ID(N'dbo.project_templates', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.project_templates (
    id NVARCHAR(64) NOT NULL PRIMARY KEY,
    name NVARCHAR(300) NOT NULL,
    description NVARCHAR(MAX) NOT NULL DEFAULT N'',
    category NVARCHAR(64) NOT NULL DEFAULT N'general',
    payload_json NVARCHAR(MAX) NOT NULL DEFAULT N'{}',
    created_at NVARCHAR(64) NOT NULL
  );
END
GO

IF OBJECT_ID(N'dbo.settings', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.settings (
    [key] NVARCHAR(128) NOT NULL PRIMARY KEY,
    [value] NVARCHAR(MAX) NOT NULL DEFAULT N''
  );
END
GO

IF OBJECT_ID(N'dbo.users', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.users (
    id NVARCHAR(64) NOT NULL PRIMARY KEY,
    username NVARCHAR(128) NOT NULL UNIQUE,
    display_name NVARCHAR(200) NOT NULL,
    role NVARCHAR(32) NOT NULL DEFAULT N'member',
    password_hash NVARCHAR(512) NOT NULL,
    created_at NVARCHAR(64) NOT NULL
  );
END
GO
