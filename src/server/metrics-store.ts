import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface StatusLineData {
  model?: {
    display_name?: string;
    id?: string;
  };
  context_window?: {
    used_percentage?: number;
    context_window_size?: number;
    total_input_tokens?: number;
    total_output_tokens?: number;
  };
  cost?: {
    total_cost_usd?: number;
  };
}

export interface UsageLimits {
  five_hour: { utilization: number; resets_at: string | null };
  seven_day: { utilization: number; resets_at: string | null };
}

const USAGE_CACHE_TTL_MS = 30_000; // 30 seconds

export class MetricsStore {
  private statusLines: Map<string, StatusLineData> = new Map();
  private usageCacheData: UsageLimits | null = null;
  private usageCacheTime: number = 0;

  updateStatusLine(sessionId: string, data: StatusLineData): void {
    this.statusLines.set(sessionId, data);
  }

  getStatusLine(sessionId: string): StatusLineData | undefined {
    return this.statusLines.get(sessionId);
  }

  removeSession(sessionId: string): void {
    this.statusLines.delete(sessionId);
  }

  async getUsageLimits(): Promise<UsageLimits> {
    const now = Date.now();
    if (this.usageCacheData && now - this.usageCacheTime < USAGE_CACHE_TTL_MS) {
      return this.usageCacheData;
    }

    try {
      const token = await this.getOAuthToken();
      if (!token) throw new Error('No OAuth token');

      const res = await fetch('https://api.anthropic.com/api/oauth/usage', {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'anthropic-beta': 'oauth-2025-04-20',
        },
      });

      if (!res.ok) throw new Error(`API returned ${res.status}`);

      const data = await res.json() as any;
      const limits: UsageLimits = {
        five_hour: {
          utilization: data.five_hour?.utilization ?? 0,
          resets_at: data.five_hour?.resets_at ?? null,
        },
        seven_day: {
          utilization: data.seven_day?.utilization ?? 0,
          resets_at: data.seven_day?.resets_at ?? null,
        },
      };

      this.usageCacheData = limits;
      this.usageCacheTime = now;
      return limits;
    } catch (error) {
      console.error('Failed to fetch usage limits:', error);
      // Return cached data if available, otherwise zeros
      return this.usageCacheData ?? {
        five_hour: { utilization: 0, resets_at: null },
        seven_day: { utilization: 0, resets_at: null },
      };
    }
  }

  private async getOAuthToken(): Promise<string | null> {
    try {
      const { stdout } = await execFileAsync('security', [
        'find-generic-password', '-s', 'Claude Code-credentials', '-w',
      ]);
      const creds = JSON.parse(stdout.trim());
      return creds?.claudeAiOauth?.accessToken ?? null;
    } catch {
      return null;
    }
  }
}
