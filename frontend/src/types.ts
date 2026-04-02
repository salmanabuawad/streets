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
