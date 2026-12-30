export type ProjectCategory =
  | 'general'
  | 'business'
  | 'product'
  | 'software'
  | 'operations'
  | 'event'
  | (string & {});

export type BuiltInPhase =
  | 'discovery'
  | 'architecture'
  | 'provisioning'
  | 'integration'
  | 'testing'
  | 'golive'
  | 'other';

export type ProjectPhase = BuiltInPhase | (string & {});

export interface PhaseDefinition {
  id: ProjectPhase;
  label: string;
  shortLabel: string;
  description: string;
  isCustom?: boolean;
}

export type ProjectStatus = 'active' | 'paused' | 'completed';

export type TaskStatus = 'todo' | 'pending' | 'in_progress' | 'hold' | 'done';

export type TaskPriority = 'critical' | 'high' | 'medium' | 'low';

export type DocCategory =
  | 'brd'
  | 'plan'
  | 'spec'
  | 'review'
  | 'sop'
  | 'risk'
  | 'meeting'
  | 'other'
  | (string & {});

export type DocStatus = 'draft' | 'review' | 'approved';

export type AiProvider = 'demo' | 'gemini' | 'openai';

export type AppLanguage = 'th' | 'en';

export type AiActionType =
  | 'chat'
  | 'next-steps'
  | 'draft-doc'
  | 'roadmap'
  | 'risk-audit'
  | 'meeting-to-tasks'
  | 'diagram';

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  contact: string;
  color: string;
}

export interface TaskComment {
  id: string;
  author: string;
  text: string;
  mentions?: string[];
  createdAt: string;
}

export interface TaskActivity {
  id: string;
  actor: string;
  action: string;
  detail?: string;
  createdAt: string;
}

export type ApprovalStatus =
  | 'none'
  | 'pending'
  | 'approved'
  | 'changes_requested'
  | 'rejected';

export interface TaskAttachment {
  id: string;
  name: string;
  kind: 'file' | 'link';
  url: string;
  mimeType?: string;
  sizeBytes?: number;
  addedBy?: string;
  createdAt: string;
}

export type WebhookPlatform = 'teams' | 'slack' | 'discord' | 'generic';

export type UserRole = 'admin' | 'member' | 'viewer';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

export interface AuthStatus {
  user: AuthUser | null;
  hasUsers: boolean;
  dbEngine: 'postgres' | 'sqlite' | 'browser';
}

export type CustomFieldType = 'text' | 'number' | 'select';

export interface CustomFieldDefinition {
  id: string;
  name: string;
  type: CustomFieldType;
  unit?: string;
  options?: string[];
}

export type AutomationTrigger =
  | 'all_subtasks_done'
  | 'task_marked_done'
  | 'status_changed_hold'
  | 'task_overdue';

export type AutomationAction =
  | 'mark_task_done'
  | 'complete_all_subtasks'
  | 'add_tag_blocked'
  | 'set_priority_high';

export interface AutomationRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  action: AutomationAction;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  category: ProjectCategory;
  customPhases: PhaseDefinition[];
  customFields: CustomFieldDefinition[];
  automationRules: AutomationRule[];
  tasks: Array<{
    title: string;
    description: string;
    phase: ProjectPhase;
    priority: TaskPriority;
    isMilestone?: boolean;
    subtasks: SubTask[];
    tags: string[];
    customFields?: Record<string, string>;
  }>;
  createdAt: string;
}

export interface ShareInfo {
  isWebMode: boolean;
  localUrl: string;
  networkUrls: string[];
  onlineCount: number;
}

export interface LiveSyncEvent {
  type: 'sync' | 'presence';
  onlineCount?: number;
  projectId?: string;
  reason?: string;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  category: ProjectCategory;
  phase: ProjectPhase;
  status: ProjectStatus;
  description: string;
  clientName: string;
  targetGoLive: string;
  techStack: string;
  customPhases: PhaseDefinition[];
  customCategories?: string[];
  customFields?: CustomFieldDefinition[];
  automationRules?: AutomationRule[];
  webhookUrl?: string;
  webhookPlatform?: WebhookPlatform;
  teamMembers: TeamMember[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectStats {
  totalTasks: number;
  doneTasks: number;
  holdTasks: number;
  pendingTasks: number;
  inProgressTasks: number;
  overdueTasks: number;
  dueSoonTasks: number;
  totalDocs: number;
  approvedDocs: number;
  totalGuidelines: number;
  completedGuidelines: number;
  progressPercent: number;
  healthScore: number;
}

export interface ProjectWithStats extends Project {
  stats: ProjectStats;
}

export interface SubTask {
  id: string;
  title: string;
  owner: string;
  isCompleted: boolean;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description: string;
  phase: ProjectPhase;
  status: TaskStatus;
  priority: TaskPriority;
  owner: string;
  assignee: string;
  startDate: string;
  dueDate: string;
  subtasks: SubTask[];
  tags: string[];
  isMilestone?: boolean;
  dependsOn?: string[];
  sortOrder?: number;
  comments?: TaskComment[];
  activities?: TaskActivity[];
  customFields?: Record<string, string>;
  approvalStatus?: ApprovalStatus;
  approvalBy?: string;
  approvalAt?: string;
  approvalNote?: string;
  attachments?: TaskAttachment[];
  estimatedHours?: number;
  loggedMinutes?: number;
  timerStartedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CrossProjectTask extends Task {
  projectName: string;
  projectCode: string;
  projectPhases: PhaseDefinition[];
}

export interface ProjectFileItem {
  id: string;
  projectId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  note: string;
  uploadedBy: string;
  externalUrl: string;
  createdAt: string;
}

export interface UploadProjectFileInput {
  projectId: string;
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
  category?: string;
  note?: string;
  uploadedBy?: string;
  externalUrl?: string;
  contentBase64?: string;
}

export interface DocumentItem {
  id: string;
  projectId: string;
  title: string;
  category: DocCategory;
  status: DocStatus;
  content: string;
  tags: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface GuidelineItem {
  id: string;
  projectId: string;
  phase: ProjectPhase;
  groupName: string;
  title: string;
  description: string;
  whyItMatters: string;
  isCompleted: boolean;
  priority: TaskPriority;
}

export interface AiMessage {
  id: string;
  projectId: string;
  role: 'user' | 'assistant';
  content: string;
  actionType: AiActionType;
  createdAt: string;
}

export interface AlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  source: 'overdue' | 'due-soon' | 'hold' | 'deadline';
  targetTab: 'tasks' | 'documents' | 'guidelines' | 'overview';
  taskId?: string;
}

export interface NextStepRecommendation {
  id: string;
  title: string;
  reason: string;
  urgency: 'critical' | 'high' | 'medium';
  phase: ProjectPhase;
  category: 'task' | 'document' | 'guideline' | 'risk';
  actionLabel: string;
  suggestedActionType:
    | 'create-task'
    | 'draft-doc'
    | 'open-guidelines'
    | 'advance-phase'
    | 'open-task';
  suggestedPayload?: {
    taskTitle?: string;
    taskDescription?: string;
    taskPriority?: TaskPriority;
    taskPhase?: ProjectPhase;
    docCategory?: DocCategory;
    docTitle?: string;
    nextPhase?: ProjectPhase;
    taskId?: string;
  };
}

export interface AppSettings {
  language: AppLanguage;
  aiProvider: AiProvider;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  openaiModel: string;
  openaiBaseUrl: string;
}

export interface CreateProjectInput {
  name: string;
  code: string;
  category: ProjectCategory;
  description: string;
  clientName: string;
  targetGoLive: string;
  techStack: string;
  applyTemplate: boolean;
  customPhases?: PhaseDefinition[];
  customCategories?: string[];
  customFields?: CustomFieldDefinition[];
  automationRules?: AutomationRule[];
  templateId?: string;
}

export interface UpdateProjectInput {
  id: string;
  name?: string;
  code?: string;
  category?: ProjectCategory;
  phase?: ProjectPhase;
  status?: ProjectStatus;
  description?: string;
  clientName?: string;
  targetGoLive?: string;
  techStack?: string;
  customPhases?: PhaseDefinition[];
  customCategories?: string[];
  customFields?: CustomFieldDefinition[];
  automationRules?: AutomationRule[];
  webhookUrl?: string;
  webhookPlatform?: WebhookPlatform;
  teamMembers?: TeamMember[];
}

export interface CreateTaskInput {
  projectId: string;
  title: string;
  description?: string;
  phase: ProjectPhase;
  status?: TaskStatus;
  priority?: TaskPriority;
  owner?: string;
  assignee?: string;
  startDate?: string;
  dueDate?: string;
  subtasks?: SubTask[];
  tags?: string[];
  isMilestone?: boolean;
  dependsOn?: string[];
  sortOrder?: number;
  customFields?: Record<string, string>;
  approvalStatus?: ApprovalStatus;
  attachments?: TaskAttachment[];
  estimatedHours?: number;
  loggedMinutes?: number;
}

export interface UpdateTaskInput {
  id: string;
  title?: string;
  description?: string;
  phase?: ProjectPhase;
  status?: TaskStatus;
  priority?: TaskPriority;
  owner?: string;
  assignee?: string;
  startDate?: string;
  dueDate?: string;
  subtasks?: SubTask[];
  tags?: string[];
  isMilestone?: boolean;
  dependsOn?: string[];
  sortOrder?: number;
  comments?: TaskComment[];
  activities?: TaskActivity[];
  customFields?: Record<string, string>;
  approvalStatus?: ApprovalStatus;
  approvalBy?: string;
  approvalAt?: string;
  approvalNote?: string;
  attachments?: TaskAttachment[];
  estimatedHours?: number;
  loggedMinutes?: number;
  timerStartedAt?: string;
  actor?: string;
}

export interface CreateDocInput {
  projectId: string;
  title: string;
  category: DocCategory;
  status?: DocStatus;
  content: string;
  tags?: string[];
}

export interface UpdateDocInput {
  id: string;
  title?: string;
  category?: DocCategory;
  status?: DocStatus;
  content?: string;
  tags?: string[];
}

export interface SuggestedTaskItem {
  title: string;
  description: string;
  phase: ProjectPhase;
  priority: TaskPriority;
  owner?: string;
  assignee?: string;
  startDate?: string;
  dueDate?: string;
  subtasks?: SubTask[];
  tags: string[];
}

export interface AiRequestInput {
  projectId: string;
  actionType: AiActionType;
  prompt: string;
  docCategory?: DocCategory;
  attachedDocIds?: string[];
}

export interface AiResponseOutput {
  reply: string;
  providerUsed: AiProvider;
  modelUsed: string;
  createdMessage: AiMessage;
  suggestedDocTitle?: string;
  suggestedTasks?: SuggestedTaskItem[];
}

export interface ImportedFilePayload {
  title: string;
  fileName: string;
  extension: string;
  filePath: string;
  content: string;
  sizeBytes: number;
  pageCount?: number;
  sheetCount?: number;
}

export interface DocumentAnalysisPlan {
  summary: string;
  detectedCategory: DocCategory;
  detectedRisks: string[];
  recommendedPhase: ProjectPhase;
  projectProfilePatch: {
    description?: string;
    clientName?: string;
    targetGoLive?: string;
    techStack?: string;
  };
  suggestedTasks: SuggestedTaskItem[];
  providerUsed: AiProvider;
  modelUsed: string;
}

export interface ApplyDocumentPlanInput {
  projectId: string;
  plan: DocumentAnalysisPlan;
  applyProfile: boolean;
  applyTasks: boolean;
  selectedTaskIndexes: number[];
  saveSummaryDoc: boolean;
  sourceDocTitle?: string;
}

export interface ApplyDocumentPlanResult {
  updatedProfile: boolean;
  tasksCreated: number;
  summaryDocCreated: boolean;
}

export interface ProjectDetailBundle {
  project: ProjectWithStats;
  tasks: Task[];
  documents: DocumentItem[];
  guidelines: GuidelineItem[];
  recommendations: NextStepRecommendation[];
  alerts: AlertItem[];
  aiMessages: AiMessage[];
}
