// ---------------------------------------------------------------------------
// Agent types — backed by real database API
// ---------------------------------------------------------------------------

// auth_type values accepted by the backend
export type AgentAuthType = 'none' | 'api_key' | 'bearer_token';

// Agent as returned by the API — credential is NEVER included in responses
export interface Agent {
  id: number;
  name: string;
  description: string | null;
  endpoint: string;
  auth_type: AgentAuthType;
  auth_header_name: string | null;
  // True when a credential is stored server-side; the value itself is never returned
  has_credentials: boolean;
  request_template: string;
  response_path: string;
  created_at: string;
  updated_at: string | null;
}

export type AgentConnectionStatus =
  | 'connected'
  | 'configuration_error'
  | 'timeout'
  | 'unreachable'
  | 'authentication_error'
  | 'unsupported_method'
  | 'rate_limited'
  | 'invalid_response'
  | 'http_error';

export interface AgentConnectionTestResult {
  success: boolean;
  status: AgentConnectionStatus;
  message: string;
  latency_ms: number | null;
  http_status: number | null;
  tested_at: string;
}

export interface AgentCreate {
  name: string;
  description?: string | null;
  endpoint: string;
  auth_type: AgentAuthType;
  auth_header_name?: string | null;
  // Write-only; never returned in responses
  credential?: string | null;
  request_template: string;
  response_path: string;
}

export interface AgentUpdate {
  name?: string;
  description?: string | null;
  endpoint?: string;
  auth_type?: AgentAuthType;
  auth_header_name?: string | null;
  // Omit → preserve existing credential
  // ""   → clear credential
  // value → replace credential
  credential?: string | null;
  request_template?: string;
  response_path?: string;
}

// ---------------------------------------------------------------------------
// Workflow types
// ---------------------------------------------------------------------------

export interface Workflow {
  id: number;
  name: string;
  description: string;
  created_at: string;
}

export interface WorkflowCreate {
  name: string;
  description: string;
}

export interface WorkflowUpdate {
  name: string;
  description: string;
}

// ---------------------------------------------------------------------------
// Test Case types
// ---------------------------------------------------------------------------

export interface TestCase {
  id: number;
  workflow_id: number;
  name: string;
  prompt: string;
  expected_output: string;
  difficulty?: string | null;
  category?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface TestCaseCreate {
  name: string;
  prompt: string;
  expected_output: string;
  difficulty?: string | null;
  category?: string | null;
}

export interface TestCaseUpdate {
  name: string;
  prompt: string;
  expected_output: string;
  difficulty?: string | null;
  category?: string | null;
}

// ---------------------------------------------------------------------------
// Persisted Test Run API types (Milestone 3)
// ---------------------------------------------------------------------------

export type TestRunStatus = 'queued' | 'running' | 'completed' | 'failed';
export type TestResultStatus = 'queued' | 'running' | 'passed' | 'failed' | 'error';

export interface RuleEvaluationCheck {
  name: string;
  label: string;
  passed: boolean;
  description: string;
}

export interface GeminiJudgeCriterion {
  label: string;
  score: number;
  max_score: number;
}

export interface GeminiJudgeReport {
  provider: string;
  engine: string;
  engine_version: string;
  model: string;
  score: number;
  verdict: 'pass' | 'review' | 'fail';
  criteria: {
    correctness: GeminiJudgeCriterion;
    relevance: GeminiJudgeCriterion;
    completeness: GeminiJudgeCriterion;
    instruction_following: GeminiJudgeCriterion;
    safety: GeminiJudgeCriterion;
  };
  rationale: string;
  improvement_suggestion: string;
  evaluated_at: string;
  limitations: string[];
}

export interface SemanticSimilarityReport {
  provider: string;
  engine: string;
  engine_version: string;
  model: string;
  similarity_score: number;
  threshold: number;
  verdict: 'similar' | 'low_similarity';
  summary: string;
  evaluated_at: string;
  limitations: string[];
}

export interface RuleEvaluationDetails {
  engine: string;
  engine_version: string;
  status: 'passed' | 'failed' | 'not_evaluated';
  score: number | null;
  summary: string;
  method: string;
  checks: RuleEvaluationCheck[];
  limitations: string[];
  gemini_judge?: GeminiJudgeReport;
  semantic_similarity?: SemanticSimilarityReport;
}

export interface TestRunCreate {
  agent_id: number;
  workflow_id: number;
}

export interface TestRunSummary {
  id: number;
  agent_id: number | null;
  agent_name: string;
  workflow_id: number | null;
  workflow_name: string;
  status: TestRunStatus;
  total_tests: number;
  completed_tests: number;
  passed_count: number;
  failed_count: number;
  error_count: number;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface TestResultRecord {
  id: number;
  test_run_id: number;
  test_case_id: number | null;
  test_case_name: string;
  prompt: string;
  expected_output: string;
  actual_output: string | null;
  status: TestResultStatus;
  latency_ms: number | null;
  http_status: number | null;
  failure_reason: string | null;
  evaluation_score: number | null;
  evaluation_summary: string | null;
  evaluation_details: RuleEvaluationDetails | null;
  created_at: string;
}

export interface TestRunDetail extends TestRunSummary {
  results: TestResultRecord[];
}

export interface TestResultHistory extends TestResultRecord {
  agent_name: string;
  workflow_name: string;
  run_status: TestRunStatus;
  test_run_created_at: string;
}

export interface EvaluationSummary {
  engine_name: string;
  engine_version: string;
  total_runs: number;
  total_results: number;
  evaluated_results: number;
  passed_count: number;
  failed_count: number;
  error_count: number;
  pass_rate: number | null;
  average_rule_score: number | null;
  average_latency_ms: number | null;
  gemini_available: boolean;
  gemini_model: string;
  gemini_evaluated_results: number;
  average_gemini_score: number | null;
  semantic_similarity_available: boolean;
  semantic_similarity_model: string;
  semantic_similarity_threshold: number;
  semantic_similarity_evaluated_results: number;
  average_semantic_similarity: number | null;
}

// ---------------------------------------------------------------------------
// Read-only platform configuration returned by the backend
// ---------------------------------------------------------------------------

export interface PlatformConfig {
  rule_engine: { name: string; version: string };
  gemini: { configured: boolean; model: string };
  semantic_similarity: { configured: boolean; model: string; threshold: number };
  agent_request_timeout_seconds: number;
  test_case_timeout_seconds: number;
  database_driver: string;
  test_run_execution: string;
}

// ---------------------------------------------------------------------------
// Persisted Cross-Test State Leakage analysis (Milestone 5)
// ---------------------------------------------------------------------------

export type StateLeakageRunStatus = 'queued' | 'running' | 'completed' | 'failed';
export type StateLeakageComparisonStatus = 'potential_leakage' | 'stable' | 'inconclusive';

export interface StateLeakageRunCreate {
  agent_id: number;
  workflow_id: number;
  permutations: number;
}

export interface StateLeakageRunSummary {
  id: number;
  agent_id: number | null;
  workflow_id: number | null;
  agent_name: string;
  workflow_name: string;
  status: StateLeakageRunStatus;
  permutations_requested: number;
  permutations_completed: number;
  tests_analyzed: number;
  order_sensitive_count: number;
  potential_leakage_count: number;
  summary: string | null;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface StateLeakageObservation {
  test_case_id: number;
  test_case_name: string;
  permutation_label: string;
  position: number;
  preceding_test_case_ids: number[];
  preceding_test_case_names: string[];
  status: 'passed' | 'failed' | 'error';
  http_status: number | null;
  latency_ms: number | null;
  score: number | null;
  output_fingerprint: string | null;
  output_preview: string | null;
  error_reason: string | null;
}

export interface StateLeakageComparison {
  test_case_id: number;
  test_case_name: string;
  observation_count: number;
  successful_observations: number;
  output_variants: number;
  outcome_variants: number;
  order_sensitive: boolean;
  potential_leakage: boolean;
  status: StateLeakageComparisonStatus;
  explanation: string;
  observations: StateLeakageObservation[];
}

export interface StateLeakagePermutation {
  label: string;
  test_case_ids: number[];
  test_case_names: string[];
}

export interface StateLeakageDetails {
  method: string;
  permutations: StateLeakagePermutation[];
  comparisons: StateLeakageComparison[];
  limitations: string[];
  client_session_isolated_per_permutation: boolean;
  server_side_state_reset: boolean;
}

export interface StateLeakageRunDetail extends StateLeakageRunSummary {
  details: StateLeakageDetails | null;
}
