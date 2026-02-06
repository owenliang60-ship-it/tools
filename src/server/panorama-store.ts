import { readdir, readFile, stat } from 'fs/promises';
import { join } from 'path';
import type { ProjectData, ProjectTask, PendingDecision } from './types.js';

const WORKSPACE_ROOT = join(process.env.HOME || '~', 'CC workspace');
const L2_PATH = join(process.env.HOME || '~', '.claude', 'long-term-memory.md');
const CACHE_TTL = 60_000; // 60 seconds

export class PanoramaStore {
  private cache: { data: ProjectData[]; timestamp: number } | null = null;

  async getProjects(): Promise<ProjectData[]> {
    if (this.cache && Date.now() - this.cache.timestamp < CACHE_TTL) {
      return this.cache.data;
    }

    const projects = await this.loadProjects();
    this.cache = { data: projects, timestamp: Date.now() };
    return projects;
  }

  private async loadProjects(): Promise<ProjectData[]> {
    // Get project directories
    const entries = await readdir(WORKSPACE_ROOT, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory() && !e.name.startsWith('.'));

    // Load L2 status table
    const l2StatusMap = await this.parseL2StatusTable();

    // Parse all projects in parallel
    const results = await Promise.allSettled(
      dirs.map(dir => this.parseProject(dir.name, l2StatusMap))
    );

    return results
      .filter((r): r is PromiseFulfilledResult<ProjectData> => r.status === 'fulfilled')
      .map(r => r.value);
  }

  private async parseProject(
    dirName: string,
    l2StatusMap: Map<string, { status: string; description: string }>
  ): Promise<ProjectData> {
    const projectPath = join(WORKSPACE_ROOT, dirName);

    // Read CLAUDE.md title
    const title = await this.parseCLAUDETitle(projectPath);

    // Read ongoing.md
    const { tasks, decisions, completions } = await this.parseOngoing(projectPath);

    // Get last activity time
    const lastActivity = await this.getLastActivity(projectPath);

    // L2 status overlay
    const l2 = l2StatusMap.get(dirName);

    return {
      name: dirName,
      title: title || dirName,
      status: l2?.status || '待定',
      description: l2?.description || title || '',
      activeTasks: tasks,
      pendingDecisions: decisions,
      recentCompletions: completions,
      lastActivity,
      path: projectPath,
    };
  }

  private async parseCLAUDETitle(projectPath: string): Promise<string> {
    try {
      const content = await readFile(join(projectPath, 'CLAUDE.md'), 'utf-8');
      const match = content.match(/^#\s+(.+)$/m);
      return match ? match[1].trim() : '';
    } catch {
      return '';
    }
  }

  private async parseOngoing(projectPath: string): Promise<{
    tasks: ProjectTask[];
    decisions: PendingDecision[];
    completions: { name: string; date: string }[];
  }> {
    try {
      const content = await readFile(join(projectPath, '.claude', 'ongoing.md'), 'utf-8');

      // Check if it's just a template (only has comments, no real content)
      const withoutComments = content.replace(/<!--[\s\S]*?-->/g, '').trim();
      const lines = withoutComments.split('\n').filter(l => l.trim() && !l.startsWith('#') && !l.startsWith('>'));
      if (lines.length === 0) {
        return { tasks: [], decisions: [], completions: [] };
      }

      const tasks = this.parseActiveTasks(content);
      const decisions = this.parsePendingDecisions(content);
      const completions = this.parseRecentCompletions(content);

      return { tasks, decisions, completions };
    } catch {
      return { tasks: [], decisions: [], completions: [] };
    }
  }

  private parseActiveTasks(content: string): ProjectTask[] {
    const tasks: ProjectTask[] = [];

    // Extract "活跃任务" section
    const activeSection = this.extractSection(content, '活跃任务');
    if (!activeSection) return tasks;

    // Split by ### headings
    const taskBlocks = activeSection.split(/^###\s+/m).filter(b => b.trim());

    for (const block of taskBlocks) {
      const lines = block.split('\n');
      const name = lines[0]?.trim();
      if (!name) continue;

      const statusMatch = block.match(/\*\*状态\*\*:\s*(.+)/);
      const progressMatch = block.match(/\*\*(?:当前进度|进度|问题|详情)\*\*:\s*(.+)/);
      const nextStepMatch = block.match(/\*\*(?:下一步|前置)\*\*:\s*(.+)/);
      const blockerMatch = block.match(/\*\*阻塞项\*\*:\s*(.+)/);

      tasks.push({
        name,
        status: statusMatch?.[1]?.trim() || '',
        progress: progressMatch?.[1]?.trim() || '',
        nextStep: nextStepMatch?.[1]?.trim() || '',
        blocker: blockerMatch?.[1]?.trim() || '',
      });
    }

    return tasks;
  }

  private parsePendingDecisions(content: string): PendingDecision[] {
    const decisions: PendingDecision[] = [];

    const section = this.extractSection(content, '待处理决策');
    if (!section) return decisions;

    // Match ### headings with emoji
    const headingMatches = section.matchAll(/^###\s+([\u{1F000}-\u{1FFFF}]|[\u2600-\u27BF])\s*(.+)$/gmu);
    for (const match of headingMatches) {
      decisions.push({
        emoji: match[1],
        description: match[2].trim(),
      });
    }

    // Also match list items with emoji
    const listMatches = section.matchAll(/^-\s+\[[ x]\]\s+([\u{1F000}-\u{1FFFF}]|[\u2600-\u27BF])\s*(.+)$/gmu);
    for (const match of listMatches) {
      decisions.push({
        emoji: match[1],
        description: match[2].trim(),
      });
    }

    return decisions;
  }

  private parseRecentCompletions(content: string): { name: string; date: string }[] {
    const completions: { name: string; date: string }[] = [];

    const section = this.extractSection(content, '最近完成');
    if (!section) return completions;

    // Match ### headings with date
    const matches = section.matchAll(/^###\s+(.+?)\s*-\s*(\d{4}-\d{2}-\d{2})/gm);
    for (const match of matches) {
      completions.push({
        name: match[1].trim(),
        date: match[2],
      });
    }

    return completions;
  }

  private extractSection(content: string, heading: string): string | null {
    const regex = new RegExp(`^##\\s+${heading}\\s*$`, 'm');
    const match = content.match(regex);
    if (!match || match.index === undefined) return null;

    const start = match.index + match[0].length;
    // Find next ## heading
    const nextHeading = content.indexOf('\n## ', start);
    return nextHeading === -1 ? content.slice(start) : content.slice(start, nextHeading);
  }

  private async getLastActivity(projectPath: string): Promise<string> {
    try {
      const claudeDir = join(projectPath, '.claude');
      const s = await stat(claudeDir);
      return s.mtime.toISOString();
    } catch {
      try {
        const s = await stat(projectPath);
        return s.mtime.toISOString();
      } catch {
        return new Date(0).toISOString();
      }
    }
  }

  private async parseL2StatusTable(): Promise<Map<string, { status: string; description: string }>> {
    const map = new Map<string, { status: string; description: string }>();

    try {
      const content = await readFile(L2_PATH, 'utf-8');

      // Find the status table after "各项目状态速览"
      const tableSection = this.extractSection(content, '各项目状态速览');
      if (!tableSection) return map;

      // Parse markdown table rows: | 项目 | 状态 | 一句话 |
      const rows = tableSection.matchAll(/^\|\s*(\S+)\s*\|\s*(\S+)\s*\|\s*(.+?)\s*\|$/gm);
      for (const row of rows) {
        const name = row[1].trim();
        if (name === '项目' || name === '---' || name.startsWith('-')) continue;
        map.set(name, {
          status: row[2].trim(),
          description: row[3].trim(),
        });
      }
    } catch {
      // L2 not available, return empty map
    }

    return map;
  }
}
