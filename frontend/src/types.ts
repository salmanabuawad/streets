export interface Session {
  access_token: string;
  token_type: string;
  user: {
    id: number;
    username: string;
    full_name: string;
    role: string;
    is_active: boolean;
  };
}

export interface DashboardStats {
  municipality_count: number;
  street_count: number;
  place_count: number;
  pending_proposals: number;
}

export interface Municipality {
  id: number;
  name_he: string;
  name_ar?: string | null;
  name_en?: string | null;
  region?: string | null;
  code?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Street {
  id: number;
  municipality_id: number;
  municipality_name?: string;
  official_code?: string | null;
  name_he: string;
  name_ar?: string | null;
  name_en?: string | null;
  status: string;
  created_at: string;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  errors: string[];
}

export interface PublicPlace {
  id: number;
  municipality_id: number;
  municipality_name?: string;
  category: string;
  name_he: string;
  name_ar?: string | null;
  name_en?: string | null;
  status: string;
  created_at: string;
}

export interface StreetFull extends Street {
  street_code?: string | null;
  official_number?: string | null;
  workflow_status: string;
  source?: string | null;
  gov_validation_status: string;
  map_link_status: string;
  confidence_score?: number | null;
  road_type?: string | null;
}

export interface ImportJob {
  id: number;
  municipality_id: number;
  source_type: string;
  file_name: string;
  file_type: string;
  status: string;
  mode: string;
  total_rows: number;
  parsed_rows: number;
  valid_rows: number;
  warning_rows: number;
  error_rows: number;
  created_by?: number | null;
  created_at: string;
  completed_at?: string | null;
}

export interface ImportJobRow {
  id: number;
  import_job_id: number;
  row_number: number;
  raw_data?: Record<string, any>;
  mapped_data?: Record<string, any>;
  normalized_data?: Record<string, any>;
  validation_status: string;
  validation_errors?: any[];
  validation_warnings?: any[];
  conflict_status?: string | null;
  gov_match_status?: string | null;
  gov_match_details?: Record<string, any>;
  commit_status: string;
  target_entity_id?: number | null;
}

export interface ColumnMappingItem {
  source_column: string;
  target_field: string;
  transform_rule?: string | null;
}

export interface GovValidationSummary {
  total: number;
  exact_match: number;
  synonym_match: number;
  probable_match: number;
  ambiguous: number;
  no_match: number;
  invalid: number;
}

export interface SegmentOut {
  id: number;
  geometry?: any;
  street_id?: number | null;
  properties?: Record<string, any>;
  source?: string | null;
}

export interface ExportJob {
  id: number;
  municipality_id?: number | null;
  export_type: string;
  status: string;
  total_records: number;
  created_at: string;
  completed_at?: string | null;
  output_file_path?: string | null;
}

export interface ExportReadinessResult {
  total: number;
  ready: number;
  not_ready: number;
  issues: Array<{ street_id: number; reasons: string[] }>;
}

export interface ImportSourceProfile {
  id: number;
  code: string;
  name: string;
  entity_type: string;
  active: boolean;
}
