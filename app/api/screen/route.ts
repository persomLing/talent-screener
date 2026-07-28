import { NextRequest, NextResponse } from "next/server";

type EvidenceBundle = {
  platform: "GitHub" | "GitLab" | "Codeberg" | "Gitee" | "稀土掘金" | "CSDN";
  project: {
    name: string;
    url: string;
    description: string;
    ownerType: string;
    license: string | null;
    stars: number;
    forks: number;
    createdAt: string;
    updatedAt: string;
    languages?: Record<string, number>;
    readmeExcerpt?: string;
  };
  person: {
    username: string;
    name: string;
    profileUrl: string;
    avatarUrl?: string;
    bio?: string;
    location?: string;
    publicEmail?: string;
    accountType: string;
    createdAt?: string;
  };
  activity: Array<{ type: string; title: string; url: string; date?: string }>;
  repositories: Array<{
    name: string;
    url: string;
    description?: string;
    fork?: boolean;
    language?: string;
    stars?: number;
    updatedAt?: string;
    license?: string | null;
  }>;
  deterministicGate: {
    source: "pass" | "fail" | "pending";
    individual: "pass" | "fail" | "pending";
    originality: "pass" | "fail" | "pending";
    reasons: string[];
  };
  chineseSignals: string[];
};

type ScreenRequest = {
  projectUrl?: string;
  profileUrl?: string;
  requirements?: string;
  ai?: { baseUrl?: string; model?: string; apiKey?: string };
};

const chinesePattern = /[\u3400-\u9fff]/;

function normalizeUrl(value: string) {
  const url = new URL(value);
  url.hash = "";
  url.search = "";
  return url;
}

async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "open-source-talent-screener",
      ...headers,
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error(`开源平台返回 ${response.status}，请检查地址或稍后重试。`);
  }
  return response.json() as Promise<T>;
}

async function fetchText(url: string, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    headers: { "User-Agent": "open-source-talent-screener", ...headers },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return "";
  return response.text();
}

function isRecent(date?: string) {
  if (!date) return false;
  const oneYearAgo = Date.now() - 365 * 24 * 60 * 60 * 1000;
  return new Date(date).getTime() >= oneYearAgo;
}

async function collectGitHub(projectUrl: URL, profileUrl?: URL): Promise<EvidenceBundle> {
  const parts = projectUrl.pathname.split("/").filter(Boolean);
  if (parts.length < 2) throw new Error("GitHub 项目地址应为 https://github.com/用户或组织/仓库。");
  const [owner, repoName] = parts;
  const api = "https://api.github.com";
  const repo = await fetchJson<any>(`${api}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`);

  let username = profileUrl?.pathname.split("/").filter(Boolean)[0];
  let contributor: any = null;
  if (!username && repo.owner?.type === "User") username = repo.owner.login;
  if (!username) {
    const contributors = await fetchJson<any[]>(`${api}/repos/${owner}/${repoName}/contributors?per_page=20`);
    contributor = contributors.find((item) => item.type === "User" && !/\[bot\]$/i.test(item.login));
    username = contributor?.login;
  }
  if (!username) throw new Error("该项目由组织账号维护，未能自动确认自然人；请补充个人用户地址。");

  const [person, repos, events, commits, languages, readmeMeta] = await Promise.all([
    fetchJson<any>(`${api}/users/${encodeURIComponent(username)}`),
    fetchJson<any[]>(`${api}/users/${encodeURIComponent(username)}/repos?sort=pushed&per_page=30&type=owner`),
    fetchJson<any[]>(`${api}/users/${encodeURIComponent(username)}/events/public?per_page=30`).catch(() => []),
    fetchJson<any[]>(`${api}/repos/${owner}/${repoName}/commits?author=${encodeURIComponent(username)}&per_page=10`).catch(
      () => [],
    ),
    fetchJson<Record<string, number>>(`${api}/repos/${owner}/${repoName}/languages`).catch(() => ({})),
    fetchJson<any>(`${api}/repos/${owner}/${repoName}/readme`).catch(() => null),
  ]);

  let readmeExcerpt = "";
  if (readmeMeta?.download_url) {
    readmeExcerpt = (await fetchText(readmeMeta.download_url)).slice(0, 4000);
  }

  const originalRepos = repos.filter((item) => !item.fork);
  const recentActivity = [
    ...commits.map((item) => ({
      type: "commit",
      title: item.commit?.message?.split("\n")[0] || "代码提交",
      url: item.html_url,
      date: item.commit?.author?.date,
    })),
    ...events.slice(0, 10).map((item) => ({
      type: item.type,
      title: `${item.type} · ${item.repo?.name || ""}`,
      url: item.repo?.name ? `https://github.com/${item.repo.name}` : person.html_url,
      date: item.created_at,
    })),
  ].filter((item) => item.url);

  const reasons: string[] = [];
  const source = repo.license ? "pass" : "fail";
  reasons.push(repo.license ? `项目许可证：${repo.license.spdx_id || repo.license.name}` : "项目未发现明确开源许可证");

  const isBot = person.type === "Bot" || /\[bot\]$/i.test(person.login);
  const individual = person.type === "User" && !isBot ? "pass" : "fail";
  reasons.push(individual === "pass" ? "平台账号类型为个人 User" : `账号类型为 ${person.type || "未知"}`);

  const hasRecent = recentActivity.some((item) => isRecent(item.date)) || originalRepos.some((item) => isRecent(item.pushed_at));
  const originality = originalRepos.length > 0 && hasRecent ? "pass" : originalRepos.length > 0 ? "pending" : "fail";
  reasons.push(`个人原创仓库 ${originalRepos.length} 个`);
  reasons.push(hasRecent ? "近 12 个月发现公开活动" : "近 12 个月活动证据不足");

  const chineseSignals: string[] = [];
  if (chinesePattern.test(person.bio || "")) chineseSignals.push("个人简介含中文");
  if (chinesePattern.test(repo.description || "")) chineseSignals.push("项目简介含中文");
  if (chinesePattern.test(readmeExcerpt)) chineseSignals.push("README 含中文");

  return {
    platform: "GitHub",
    project: {
      name: repo.full_name,
      url: repo.html_url,
      description: repo.description || "",
      ownerType: repo.owner?.type || "Unknown",
      license: repo.license?.spdx_id || repo.license?.name || null,
      stars: repo.stargazers_count || 0,
      forks: repo.forks_count || 0,
      createdAt: repo.created_at,
      updatedAt: repo.pushed_at || repo.updated_at,
      languages,
      readmeExcerpt,
    },
    person: {
      username: person.login,
      name: person.name || person.login,
      profileUrl: person.html_url,
      avatarUrl: person.avatar_url,
      bio: person.bio || "",
      location: person.location || "",
      publicEmail: person.email || "",
      accountType: person.type || "Unknown",
      createdAt: person.created_at,
    },
    activity: recentActivity.slice(0, 16),
    repositories: repos.slice(0, 12).map((item) => ({
      name: item.full_name,
      url: item.html_url,
      description: item.description || "",
      fork: Boolean(item.fork),
      language: item.language || "",
      stars: item.stargazers_count || 0,
      updatedAt: item.pushed_at || item.updated_at,
      license: item.license?.spdx_id || item.license?.name || null,
    })),
    deterministicGate: { source, individual, originality, reasons },
    chineseSignals,
  };
}

async function collectGitLab(projectUrl: URL, profileUrl?: URL): Promise<EvidenceBundle> {
  const parts = projectUrl.pathname.split("/").filter(Boolean);
  const dashIndex = parts.indexOf("-");
  const projectParts = dashIndex >= 0 ? parts.slice(0, dashIndex) : parts;
  if (projectParts.length < 2) throw new Error("GitLab 项目地址应包含命名空间和项目名。");
  const projectPath = projectParts.join("/");
  const api = "https://gitlab.com/api/v4";
  const project = await fetchJson<any>(`${api}/projects/${encodeURIComponent(projectPath)}`);

  let username = profileUrl?.pathname.split("/").filter(Boolean)[0];
  if (!username && project.namespace?.kind === "user") username = project.namespace.path;
  if (!username) throw new Error("该 GitLab 项目属于 Group；请补充候选人的个人用户地址。");

  const users = await fetchJson<any[]>(`${api}/users?username=${encodeURIComponent(username)}`);
  const person = users.find((item) => item.username.toLowerCase() === username!.toLowerCase());
  if (!person) throw new Error("未找到对应的 GitLab 个人用户。");

  const [repos, events, contributors, languages] = await Promise.all([
    fetchJson<any[]>(`${api}/users/${person.id}/projects?simple=true&owned=true&per_page=30&order_by=last_activity_at`).catch(
      () => [],
    ),
    fetchJson<any[]>(`${api}/users/${person.id}/events?per_page=30`).catch(() => []),
    fetchJson<any[]>(`${api}/projects/${project.id}/repository/contributors?per_page=30`).catch(() => []),
    fetchJson<Record<string, number>>(`${api}/projects/${project.id}/languages`).catch(() => ({})),
  ]);

  const originalRepos = repos.filter((item) => !item.forked_from_project);
  const relatedContributor = contributors.find(
    (item) => item.name === person.name || item.email === person.public_email,
  );
  const activity = events.slice(0, 16).map((item) => ({
    type: item.action_name || item.target_type || "activity",
    title: item.push_data?.commit_title || item.target_title || item.action_name || "公开活动",
    url: item.target_url || item.project?.web_url || person.web_url,
    date: item.created_at,
  }));

  const license = project.license?.key || project.license?.name || null;
  const source = license ? "pass" : "fail";
  const individual = person.bot ? "fail" : person.state === "active" ? "pass" : "pending";
  const hasRecent = activity.some((item) => isRecent(item.date)) || repos.some((item) => isRecent(item.last_activity_at));
  const originality =
    originalRepos.length > 0 && hasRecent && relatedContributor
      ? "pass"
      : originalRepos.length > 0 && hasRecent
        ? "pending"
        : "fail";
  const reasons = [
    license ? `项目许可证：${license}` : "项目未发现明确开源许可证",
    person.bot ? "账号被标记为 Bot" : "GitLab 活跃个人用户",
    `个人拥有项目 ${originalRepos.length} 个`,
    relatedContributor ? "候选人可与项目贡献记录对应" : "候选人与项目贡献仍需人工复核",
    hasRecent ? "近 12 个月发现公开活动" : "近 12 个月活动证据不足",
  ];

  const chineseSignals: string[] = [];
  if (chinesePattern.test(person.bio || "")) chineseSignals.push("个人简介含中文");
  if (chinesePattern.test(project.description || "")) chineseSignals.push("项目简介含中文");

  return {
    platform: "GitLab",
    project: {
      name: project.path_with_namespace,
      url: project.web_url,
      description: project.description || "",
      ownerType: project.namespace?.kind || "Unknown",
      license,
      stars: project.star_count || 0,
      forks: project.forks_count || 0,
      createdAt: project.created_at,
      updatedAt: project.last_activity_at,
      languages,
    },
    person: {
      username: person.username,
      name: person.name || person.username,
      profileUrl: person.web_url,
      avatarUrl: person.avatar_url,
      bio: person.bio || "",
      location: person.location || "",
      publicEmail: person.public_email || "",
      accountType: person.bot ? "Bot" : "User",
      createdAt: person.created_at,
    },
    activity,
    repositories: repos.slice(0, 12).map((item) => ({
      name: item.path_with_namespace,
      url: item.web_url,
      description: item.description || "",
      fork: Boolean(item.forked_from_project),
      stars: item.star_count || 0,
      updatedAt: item.last_activity_at,
      license: item.license?.key || null,
    })),
    deterministicGate: { source, individual, originality, reasons },
    chineseSignals,
  };
}

function htmlText(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function metaContent(html: string, key: string) {
  const patterns = [
    new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]+content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${key}["']`, "i"),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return htmlText(match[1]);
  }
  return "";
}

async function collectArticle(
  articleUrl: URL,
  profileUrl?: URL,
): Promise<EvidenceBundle> {
  const isJuejin = articleUrl.hostname === "juejin.cn";
  const platform = isJuejin ? "稀土掘金" : "CSDN";
  const html = await fetchText(articleUrl.toString());
  if (!html) throw new Error(`未能读取${platform}公开文章，请检查地址或稍后重试。`);
  const text = htmlText(html).slice(0, 10_000);
  const title =
    metaContent(html, "og:title") ||
    htmlText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "") ||
    "公开技术文章";
  const description =
    metaContent(html, "description") || metaContent(html, "og:description") || text.slice(0, 500);
  const profileParts = profileUrl?.pathname.split("/").filter(Boolean) || [];
  const username = profileParts.at(-1) || (isJuejin ? "待核验作者" : articleUrl.pathname.split("/").filter(Boolean)[0]) || "待核验作者";
  const author =
    metaContent(html, "author") ||
    metaContent(html, "article:author") ||
    username;
  const individualBlocked = /(官方|公司|企业|团队|学院|研究院|实验室|社区|资讯|客服|平台)/i.test(author);
  const individual = profileUrl && !individualBlocked ? "pass" : individualBlocked ? "fail" : "pending";
  const published =
    metaContent(html, "article:published_time") ||
    metaContent(html, "datePublished") ||
    new Date().toISOString();
  const reasons = [
    `${platform}公开技术文章`,
    individual === "pass" ? "文章与个人作者主页可对应" : individual === "fail" ? "作者疑似机构账号" : "作者个人身份仍需核验",
    "文章内容可作为中文表达与专业判断证据",
    "尚需补充开源项目与代码贡献证据",
  ];
  const chineseSignals = chinesePattern.test(`${title} ${description} ${text}`)
    ? ["中文技术文章"]
    : [];

  return {
    platform,
    project: {
      name: title,
      url: articleUrl.toString(),
      description,
      ownerType: individual === "pass" ? "User" : "Unknown",
      license: "公开技术文章",
      stars: 0,
      forks: 0,
      createdAt: published,
      updatedAt: published,
      readmeExcerpt: text.slice(0, 4000),
    },
    person: {
      username,
      name: author,
      profileUrl: profileUrl?.toString() || articleUrl.origin,
      bio: `${platform}技术作者`,
      accountType: individual === "pass" ? "User" : "Unknown",
    },
    activity: [
      {
        type: "article",
        title,
        url: articleUrl.toString(),
        date: published,
      },
    ],
    repositories: [],
    deterministicGate: {
      source: "pass",
      individual,
      originality: "pending",
      reasons,
    },
    chineseSignals,
  };
}

function explicitLicense(value: any) {
  const license =
    typeof value === "string"
      ? value
      : value?.spdx_id || value?.key || value?.name;
  if (!license || ["NOASSERTION", "OTHER", "UNKNOWN"].includes(String(license).toUpperCase())) {
    return null;
  }
  return String(license);
}

async function collectForge(
  projectUrl: URL,
  profileUrl: URL | undefined,
  platform: "Codeberg" | "Gitee",
): Promise<EvidenceBundle> {
  const parts = projectUrl.pathname.split("/").filter(Boolean);
  if (parts.length < 2) throw new Error(`${platform} 项目地址应包含个人用户名和仓库名。`);
  const [owner, repoName] = parts;
  const isCodeberg = platform === "Codeberg";
  const api = isCodeberg ? "https://codeberg.org/api/v1" : "https://gitee.com/api/v5";
  const repo = await fetchJson<any>(
    `${api}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`,
  );
  const username =
    profileUrl?.pathname.split("/").filter(Boolean)[0] ||
    repo.owner?.login ||
    repo.owner?.name ||
    owner;
  const [person, repos] = await Promise.all([
    fetchJson<any>(`${api}/users/${encodeURIComponent(username)}`),
    fetchJson<any[]>(
      `${api}/users/${encodeURIComponent(username)}/repos?${isCodeberg ? "limit=30" : "per_page=30&sort=updated"}`,
    ).catch(() => []),
  ]);

  const license = explicitLicense(repo.license);
  const isBot =
    Boolean(person.bot) ||
    person.type === "Bot" ||
    /\[bot\]$/i.test(person.login || person.name || username);
  const isOrganization = person.type === "Organization" || person.is_admin === false && person.login !== username;
  const individual = !isBot && !isOrganization ? "pass" : "fail";
  const originalRepos = repos.filter((item) => !item.fork && !item.mirror);
  const activity = originalRepos.slice(0, 16).map((item) => ({
    type: "repository",
    title: item.full_name || item.name,
    url: item.html_url || `${projectUrl.origin}/${username}/${item.name}`,
    date: item.pushed_at || item.updated_at,
  }));
  const hasRecent = activity.some((item) => isRecent(item.date));
  const originality = originalRepos.length > 0 && hasRecent ? "pass" : originalRepos.length ? "pending" : "fail";
  const source = license ? "pass" : "fail";
  const reasons = [
    license ? `项目许可证：${license}` : "项目未发现明确开源许可证",
    individual === "pass" ? `${platform} 个人用户账号` : "账号可能属于组织或机器人",
    `个人原创仓库 ${originalRepos.length} 个`,
    hasRecent ? "近 12 个月发现公开活动" : "近 12 个月活动证据不足",
  ];
  const bio = person.description || person.bio || "";
  const chineseSignals: string[] = [];
  if (chinesePattern.test(bio)) chineseSignals.push("个人简介含中文");
  if (chinesePattern.test(repo.description || "")) chineseSignals.push("项目简介含中文");

  return {
    platform,
    project: {
      name: repo.full_name || `${owner}/${repoName}`,
      url: repo.html_url || projectUrl.toString(),
      description: repo.description || "",
      ownerType: individual === "pass" ? "User" : person.type || "Unknown",
      license,
      stars: repo.stars_count || repo.stargazers_count || 0,
      forks: repo.forks_count || 0,
      createdAt: repo.created_at,
      updatedAt: repo.pushed_at || repo.updated_at,
    },
    person: {
      username: person.login || username,
      name: person.full_name || person.name || person.login || username,
      profileUrl: person.html_url || `${projectUrl.origin}/${username}`,
      avatarUrl: person.avatar_url,
      bio,
      location: person.location || person.address || "",
      publicEmail: person.email || "",
      accountType: individual === "pass" ? "User" : person.type || "Unknown",
      createdAt: person.created_at,
    },
    activity,
    repositories: repos.slice(0, 12).map((item) => ({
      name: item.full_name || item.name,
      url: item.html_url || `${projectUrl.origin}/${username}/${item.name}`,
      description: item.description || "",
      fork: Boolean(item.fork),
      language: item.language || "",
      stars: item.stars_count || item.stargazers_count || 0,
      updatedAt: item.pushed_at || item.updated_at,
      license: explicitLicense(item.license),
    })),
    deterministicGate: { source, individual, originality, reasons },
    chineseSignals,
  };
}

function parseAiJson(text: string) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  return JSON.parse(cleaned);
}

function normalizeAiResult(raw: any, evidence: EvidenceBundle) {
  const dimensions = [
    ["好奇心", 15],
    ["技术品味", 20],
    ["AI 杠杆", 25],
    ["学习速度", 20],
    ["泛化能力", 20],
  ].map(([label, max], index) => ({
    label,
    max,
    score: Math.max(0, Math.min(Number(max), Number(raw.dimensions?.[index]?.score) || 0)),
  }));
  const baseScore = dimensions.reduce((sum, item) => sum + item.score, 0);
  const gateFailed = Object.values(evidence.deterministicGate).includes("fail");
  const verdict = gateFailed
    ? "reject"
    : raw.verdict === "recommended" || raw.verdict === "watch" || raw.verdict === "reject"
      ? raw.verdict
      : baseScore >= 70
        ? "recommended"
        : baseScore >= 55
          ? "watch"
          : "reject";
  const level = baseScore >= 85 ? "S" : baseScore >= 70 ? "A" : baseScore >= 55 ? "B" : "C";
  const safeList = (value: unknown, fallback: string[]) =>
    Array.isArray(value) ? value.filter((item) => typeof item === "string").slice(0, 5) : fallback;

  return {
    id: `${evidence.platform.toLowerCase()}:${evidence.person.username}:${Date.now()}`,
    reviewedAt: new Intl.DateTimeFormat("zh-CN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Shanghai",
    }).format(new Date()),
    verdict,
    score: baseScore,
    level,
    candidate: {
      name: evidence.person.name,
      username: evidence.person.username,
      avatarUrl: evidence.person.avatarUrl,
      profileUrl: evidence.person.profileUrl,
      projectUrl: evidence.project.url,
      contact: evidence.person.publicEmail || undefined,
      location: evidence.person.location || undefined,
      chineseSignals: evidence.chineseSignals,
    },
    gate: evidence.deterministicGate,
    summary:
      typeof raw.summary === "string"
        ? raw.summary.slice(0, 320)
        : "AI 未返回完整总结，请根据证据链接人工复核。",
    highlights: safeList(raw.highlights, ["已完成平台内证据采集"]),
    risks: safeList(raw.risks, ["需要人工复核 AI 结论"]),
    dimensions,
    evidence: [
      { label: "来源项目", url: evidence.project.url },
      { label: "个人主页", url: evidence.person.profileUrl },
      ...evidence.activity.slice(0, 4).map((item) => ({ label: item.type, url: item.url })),
    ],
  };
}

async function callAi(input: ScreenRequest, evidence: EvidenceBundle) {
  const baseUrl = input.ai?.baseUrl?.trim();
  const apiKey = input.ai?.apiKey?.trim();
  const model = input.ai?.model?.trim();
  if (!baseUrl || !apiKey || !model) throw new Error("AI 接口地址、模型和 API Key 均不能为空。");

  const parsedBase = new URL(baseUrl);
  const isLocal = parsedBase.hostname === "localhost" || parsedBase.hostname === "127.0.0.1";
  if (parsedBase.protocol !== "https:" && !(parsedBase.protocol === "http:" && isLocal)) {
    throw new Error("AI 接口必须使用 HTTPS；本地开发可使用 localhost。");
  }
  parsedBase.pathname = `${parsedBase.pathname.replace(/\/+$/, "")}/chat/completions`;

  const compactEvidence = {
    ...evidence,
    project: { ...evidence.project, readmeExcerpt: evidence.project.readmeExcerpt?.slice(0, 2500) },
    repositories: evidence.repositories.slice(0, 10),
    activity: evidence.activity.slice(0, 12),
  };
  const system = `你是技术人才审核员。只依据输入中的公开代码平台或技术文章证据审核，不编造事实。
先尊重 deterministicGate：任何 fail 都不得推荐；pending 必须写入风险。
按五维评分：好奇心15、技术品味20、AI杠杆25、学习速度20、泛化能力20。
返回纯 JSON，结构为：
{"verdict":"recommended|watch|reject","summary":"120字以内中文结论","highlights":["最多5条"],"risks":["最多5条"],"dimensions":[{"label":"好奇心","score":0},{"label":"技术品味","score":0},{"label":"AI杠杆","score":0},{"label":"学习速度","score":0},{"label":"泛化能力","score":0}]}
没有证据的维度给低分，不得以名气、star 或公司背景代替能力证据。`;

  const response = await fetch(parsedBase.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: `人才要求：${input.requirements || "AI Native 产品工程师"}\n\n公开证据：${JSON.stringify(compactEvidence)}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`AI 接口调用失败（${response.status}）：${detail || "请检查地址、模型和密钥"}`);
  }
  const payload = await response.json();
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("AI 接口未返回可读取的审核结果。");
  return parseAiJson(content);
}

export async function POST(request: NextRequest) {
  try {
    const input = (await request.json()) as ScreenRequest;
    if (!input.projectUrl) throw new Error("请提供项目地址。");
    const projectUrl = normalizeUrl(input.projectUrl);
    const profileUrl = input.profileUrl ? normalizeUrl(input.profileUrl) : undefined;

    let evidence: EvidenceBundle;
    if (projectUrl.hostname === "github.com") {
      if (profileUrl && profileUrl.hostname !== "github.com") {
        throw new Error("项目与个人地址必须来自同一平台。");
      }
      evidence = await collectGitHub(projectUrl, profileUrl);
    } else if (projectUrl.hostname === "gitlab.com") {
      if (profileUrl && profileUrl.hostname !== "gitlab.com") {
        throw new Error("项目与个人地址必须来自同一平台。");
      }
      evidence = await collectGitLab(projectUrl, profileUrl);
    } else if (projectUrl.hostname === "codeberg.org") {
      if (profileUrl && profileUrl.hostname !== "codeberg.org") {
        throw new Error("项目与个人地址必须来自同一平台。");
      }
      evidence = await collectForge(projectUrl, profileUrl, "Codeberg");
    } else if (projectUrl.hostname === "gitee.com") {
      if (profileUrl && profileUrl.hostname !== "gitee.com") {
        throw new Error("项目与个人地址必须来自同一平台。");
      }
      evidence = await collectForge(projectUrl, profileUrl, "Gitee");
    } else if (
      projectUrl.hostname === "juejin.cn" ||
      projectUrl.hostname === "blog.csdn.net"
    ) {
      if (
        profileUrl &&
        profileUrl.hostname !== projectUrl.hostname &&
        !(projectUrl.hostname === "blog.csdn.net" && profileUrl.hostname.endsWith(".csdn.net"))
      ) {
        throw new Error("文章与作者地址必须来自同一内容平台。");
      }
      evidence = await collectArticle(projectUrl, profileUrl);
    } else {
      throw new Error("当前版本支持四个代码平台及稀土掘金、CSDN公开文章。");
    }

    const aiResult = await callAi(input, evidence);
    return NextResponse.json({ result: normalizeAiResult(aiResult, evidence) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "审核失败，请稍后重试。";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
