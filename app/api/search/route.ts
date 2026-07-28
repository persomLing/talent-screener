import { NextRequest, NextResponse } from "next/server";

type SearchInput = {
  keywords?: string;
  platform?: "all" | "github" | "gitlab";
  language?: string;
  activeWithin?: number;
  chineseOnly?: boolean;
  sort?: "updated" | "stars";
};

type TalentResult = {
  id: string;
  platform: "GitHub" | "GitLab";
  name: string;
  username: string;
  avatarUrl?: string;
  profileUrl: string;
  projectName: string;
  projectUrl: string;
  description: string;
  contact?: string;
  location?: string;
  language?: string;
  stars: number;
  updatedAt: string;
  license: string;
  chineseSignals: string[];
  matchReasons: string[];
};

const chinesePattern = /[\u3400-\u9fff]/;

function hasExplicitLicense(license: any) {
  const identifier = license?.spdx_id || license?.key || license?.name;
  return Boolean(identifier && !["NOASSERTION", "OTHER"].includes(String(identifier).toUpperCase()));
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "open-source-talent-screener",
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    if (response.status === 403) throw new Error("平台公开接口访问次数已达上限，请稍后再试。");
    throw new Error(`开源平台搜索失败（${response.status}）。`);
  }
  return response.json() as Promise<T>;
}

function dateBoundary(months: number) {
  const date = new Date();
  date.setUTCMonth(date.getUTCMonth() - months);
  return date.toISOString().slice(0, 10);
}

function isAfterBoundary(value: string, months: number) {
  return new Date(value).getTime() >= new Date(dateBoundary(months)).getTime();
}

function chineseSignals(...texts: Array<string | undefined>) {
  const labels = ["个人简介含中文", "项目简介含中文", "项目名称含中文"];
  return texts.reduce<string[]>((result, text, index) => {
    if (text && chinesePattern.test(text)) result.push(labels[index]);
    return result;
  }, []);
}

async function searchGitHub(input: Required<SearchInput>): Promise<TalentResult[]> {
  const qualifiers = [
    input.keywords,
    input.language ? `language:${input.language}` : "",
    `pushed:>=${dateBoundary(input.activeWithin)}`,
    "archived:false",
    "mirror:false",
    "template:false",
  ]
    .filter(Boolean)
    .join(" ");
  const sort = input.sort === "stars" ? "stars" : "updated";
  const payload = await fetchJson<any>(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(qualifiers)}&sort=${sort}&order=desc&per_page=24`,
  );
  const candidates = (payload.items || [])
    .filter((repo: any) => repo.owner?.type === "User" && hasExplicitLicense(repo.license))
    .slice(0, 14);

  const results = await Promise.all(
    candidates.map(async (repo: any) => {
      const user = await fetchJson<any>(`https://api.github.com/users/${encodeURIComponent(repo.owner.login)}`).catch(
        () => null,
      );
      if (!user || user.type !== "User" || /\[bot\]$/i.test(user.login)) return null;
      const signals = chineseSignals(user.bio, repo.description, repo.name);
      if (input.chineseOnly && signals.length === 0) return null;
      const matchReasons = [
        `${repo.license.spdx_id || repo.license.name} 开源许可证`,
        `${repo.language || "多语言"} 主要项目`,
        `近 ${input.activeWithin} 个月有更新`,
      ];
      if (signals.length) matchReasons.push("发现中文公开信息");
      return {
        id: `github:${user.login}:${repo.id}`,
        platform: "GitHub" as const,
        name: user.name || user.login,
        username: user.login,
        avatarUrl: user.avatar_url,
        profileUrl: user.html_url,
        projectName: repo.full_name,
        projectUrl: repo.html_url,
        description: repo.description || "暂无项目简介",
        contact: user.email || undefined,
        location: user.location || undefined,
        language: repo.language || undefined,
        stars: repo.stargazers_count || 0,
        updatedAt: repo.pushed_at || repo.updated_at,
        license: repo.license.spdx_id || repo.license.name,
        chineseSignals: signals,
        matchReasons,
      };
    }),
  );
  return results.filter(Boolean) as TalentResult[];
}

async function searchGitLab(input: Required<SearchInput>): Promise<TalentResult[]> {
  const projects = await fetchJson<any[]>(
    `https://gitlab.com/api/v4/projects?search=${encodeURIComponent(input.keywords)}&visibility=public&simple=true&order_by=${input.sort === "stars" ? "star_count" : "last_activity_at"}&sort=desc&per_page=24`,
  );
  const personalProjects = projects
    .filter(
      (project) =>
        project.namespace?.kind === "user" &&
        isAfterBoundary(project.last_activity_at, input.activeWithin),
    )
    .slice(0, 12);

  const results = await Promise.all(
    personalProjects.map(async (project) => {
      const [fullProject, users, languages] = await Promise.all([
        fetchJson<any>(`https://gitlab.com/api/v4/projects/${project.id}?license=true`).catch(() => project),
        fetchJson<any[]>(
          `https://gitlab.com/api/v4/users?username=${encodeURIComponent(project.namespace.path)}`,
        ).catch(() => []),
        input.language
          ? fetchJson<Record<string, number>>(
              `https://gitlab.com/api/v4/projects/${project.id}/languages`,
            ).catch(() => ({}))
          : Promise.resolve({}),
      ]);
      const user = users.find(
        (item) => item.username.toLowerCase() === project.namespace.path.toLowerCase(),
      );
      const license = fullProject.license?.key || fullProject.license?.name;
      if (!user || user.bot || !hasExplicitLicense(fullProject.license)) return null;
      const dominantLanguage =
        Object.entries(languages).sort((a, b) => b[1] - a[1])[0]?.[0] || undefined;
      if (
        input.language &&
        !Object.keys(languages).some(
          (language) => language.toLowerCase() === input.language.toLowerCase(),
        )
      ) {
        return null;
      }
      const signals = chineseSignals(user.bio, project.description, project.name);
      if (input.chineseOnly && signals.length === 0) return null;
      const matchReasons = [
        `${license} 开源许可证`,
        `${dominantLanguage || input.language || "多语言"} 项目`,
        `近 ${input.activeWithin} 个月有更新`,
      ];
      if (signals.length) matchReasons.push("发现中文公开信息");
      return {
        id: `gitlab:${user.username}:${project.id}`,
        platform: "GitLab" as const,
        name: user.name || user.username,
        username: user.username,
        avatarUrl: user.avatar_url,
        profileUrl: user.web_url,
        projectName: project.path_with_namespace,
        projectUrl: project.web_url,
        description: project.description || "暂无项目简介",
        contact: user.public_email || undefined,
        location: user.location || undefined,
        language: dominantLanguage || input.language || undefined,
        stars: project.star_count || 0,
        updatedAt: project.last_activity_at,
        license,
        chineseSignals: signals,
        matchReasons,
      };
    }),
  );
  return results.filter(Boolean) as TalentResult[];
}

export async function POST(request: NextRequest) {
  try {
    const raw = (await request.json()) as SearchInput;
    const input: Required<SearchInput> = {
      keywords: raw.keywords?.trim() || "agent MCP LLM",
      platform: raw.platform || "all",
      language: raw.language?.trim() || "",
      activeWithin: Math.min(36, Math.max(1, Number(raw.activeWithin) || 12)),
      chineseOnly: Boolean(raw.chineseOnly),
      sort: raw.sort === "stars" ? "stars" : "updated",
    };

    const tasks: Array<Promise<TalentResult[]>> = [];
    if (input.platform === "all" || input.platform === "github") tasks.push(searchGitHub(input));
    if (input.platform === "all" || input.platform === "gitlab") tasks.push(searchGitLab(input));
    const settled = await Promise.allSettled(tasks);
    const results = settled.flatMap((item) => (item.status === "fulfilled" ? item.value : []));
    if (!results.length && settled.every((item) => item.status === "rejected")) {
      const firstFailure = settled.find((item) => item.status === "rejected");
      throw firstFailure && firstFailure.status === "rejected"
        ? firstFailure.reason
        : new Error("搜索失败。");
    }
    results.sort((a, b) =>
      input.sort === "stars"
        ? b.stars - a.stars
        : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
    return NextResponse.json({
      results: results.slice(0, 18),
      meta: {
        count: Math.min(results.length, 18),
        platforms: [...new Set(results.map((item) => item.platform))],
        note: "仅返回个人账号且具有明确开源许可证的项目。",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "搜索失败，请稍后重试。" },
      { status: 400 },
    );
  }
}
