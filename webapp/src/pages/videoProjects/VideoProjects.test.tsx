import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../lib/types";
import { AppShell } from "../../components/AppShell";
import VideoProjectHome from "./VideoProjectHome";
import OriginalProject, { CreateOriginal, NarrationStage, StoryboardStage } from "./OriginalProject";
import { FinalStage, MusicStage, RemotionTimeline, SampleStage } from "./ProjectShared";
import { CreateBenchmark, ReplacementStage, ReportStage, ShotEditor } from "./BenchmarkProject";
import { projectType, sampleApproved, shotReady, type ProjectFile, type ProjectSnapshot } from "./useVideoProject";

const state = vi.hoisted(() => ({
  resources: { core: { tasks: [] as Task[] } },
  refresh: vi.fn(),
}));

vi.mock("@/AppContext", () => ({
  useApp: () => ({ resources: state.resources, loading: false, loadError: "", notice: null, refresh: state.refresh }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  state.resources = { core: { tasks: [] } };
  state.refresh.mockReset();
});

function makeTask(values: Partial<Task> = {}): Task {
  return {
    content_id: "project-1",
    title: "真实项目",
    state: "topic_approved",
    pillar: "enterprise_ai",
    audience: "business_owners",
    scripts: { master: "正式文案" },
    files: [],
    asset_plan: [],
    quality: {},
    publications: {},
    metrics: {},
    retrospective: "",
    events: [],
    updated_at: "2026-11-05T10:00:00",
    ...values,
  };
}

function makeSnapshot(values: Partial<ProjectSnapshot> = {}): ProjectSnapshot {
  return {
    workflow_stage: 0,
    manuscript: { title: "真实项目", text: "正式文案" },
    shots: [],
    ...values,
  };
}

function makeFile(id: number, kind = "video", values: Record<string, unknown> = {}): ProjectFile {
  return {
    id,
    kind,
    original_name: `${kind}-${id}.mp4`,
    url: `/api/files/${id}/media`,
    media_info: { duration_seconds: 4, streams: [{ codec_type: kind === "audio" ? "audio" : "video" }], ...values },
  };
}

function jobResponse(kind: string, status: string, result?: unknown, payload: Record<string, unknown> = {}, httpStatus = 200) {
  return new Response(JSON.stringify({
    id: "job-1", kind, aggregate_id: "project-1", status,
    stage: status === "succeeded" ? "succeeded" : "running",
    progress: status === "succeeded" ? 1 : 0,
    input: { payload }, result, error: status === "failed" ? { message: "后台执行失败" } : null,
  }), { status: httpStatus });
}

function jobProtocol(result: unknown, kind: string, payload: Record<string, unknown> = {}) {
  return (url: string) => {
    if (url.endsWith("/project-jobs")) return new Response(JSON.stringify({ jobs: [] }), { status: 200 });
    if (url.includes("/project-jobs/")) return jobResponse(kind, "succeeded", result, payload);
    return undefined;
  };
}

function applyUpdate(update: ReturnType<typeof vi.fn>, initial: ProjectSnapshot) {
  return update.mock.calls.reduce((current, call) => {
    const patch = call[0];
    return typeof patch === "function" ? patch(current) : { ...current, ...patch };
  }, initial);
}

describe("视频项目导航与首页", () => {
  it("主项进入项目首页，并提供原创和对标子菜单", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AppShell><div>内容</div></AppShell></MemoryRouter>);
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    expect(screen.getByRole("link", { name: "视频项目" })).toHaveAttribute("href", "/projects");
    await user.click(screen.getByRole("button", { name: "展开视频项目" }));
    expect(screen.getByRole("link", { name: "原创" })).toHaveAttribute("href", "/projects/original");
    expect(screen.getByRole("link", { name: "对标" })).toHaveAttribute("href", "/projects/benchmark");
  });

  it("按真实项目类型过滤，并链接到对应项目编号", async () => {
    const original = makeTask({ content_id: "old-001", source: { type: "manual" } });
    const benchmark = makeTask({ content_id: "benchmark-002", title: "参考项目", source: { project_type: "benchmark" } });
    state.resources = { core: { tasks: [original, benchmark] } };
    render(<MemoryRouter><VideoProjectHome /></MemoryRouter>);
    expect(projectType(original)).toBe("original");
    expect(screen.getByRole("link", { name: /old-001/ })).toHaveAttribute("href", "/projects/original/old-001");
    fireEvent.change(screen.getByLabelText("项目类型"), { target: { value: "benchmark" } });
    expect(screen.queryByText("old-001")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /benchmark-002/ })).toHaveAttribute("href", "/projects/benchmark/benchmark-002");
  });
});

describe("原创流程门槛", () => {
  it("缺少正式文案、平台或画幅时不创建项目，叙事方向可留空", async () => {
    const created = vi.fn();
    render(<CreateOriginal onCreated={created} />);
    await userEvent.click(screen.getByRole("button", { name: "确认方案，进入视频生成 →" }));
    expect(screen.getByRole("alert")).toHaveTextContent("文案、目标平台、画幅");
    expect(screen.getByRole("alert")).not.toHaveTextContent("叙事方向");
    expect(created).not.toHaveBeenCalled();
  });

  it("创建成功后先刷新真实项目列表再进入项目", async () => {
    const task = makeTask({ content_id: "new-001" });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify(task), { status: 200 })));
    const created = vi.fn();
    render(<CreateOriginal onCreated={created} />);
    fireEvent.change(screen.getByLabelText(/叙事方向/), { target: { value: "真实方向" } });
    fireEvent.change(screen.getByLabelText(/正式文案/), { target: { value: "真实文案" } });
    fireEvent.click(screen.getByLabelText("抖音"));
    fireEvent.click(screen.getByLabelText("竖屏 9:16 · 1080 × 1920"));
    await userEvent.click(screen.getByRole("button", { name: "确认方案，进入视频生成 →" }));
    await waitFor(() => expect(created).toHaveBeenCalledWith(task));
    expect(state.refresh).toHaveBeenCalled();
    expect(state.refresh.mock.invocationCallOrder[0]).toBeLessThan(created.mock.invocationCallOrder[0]);
    const saveCall = vi.mocked(fetch).mock.calls.find(call => String(call[0]).endsWith("/yingxu"));
    expect(JSON.parse(String(saveCall?.[1]?.body)).snapshot.workflow_stage).toBe(1);
  });

  it("完整手写文案不要求叙事方向也可以进入下一步", async () => {
    const task = makeTask({ content_id: "manual-001" });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify(task), { status: 200 })));
    const created = vi.fn();
    render(<CreateOriginal onCreated={created} />);
    fireEvent.change(screen.getByLabelText(/正式文案/), { target: { value: "这是一份完整的人工文案" } });
    fireEvent.click(screen.getByLabelText("抖音"));
    fireEvent.click(screen.getByLabelText("竖屏 9:16 · 1080 × 1920"));
    await userEvent.click(screen.getByRole("button", { name: "确认方案，进入视频生成 →" }));
    await waitFor(() => expect(created).toHaveBeenCalledWith(task));
  });

  it("文案为空时按方向生成，已有文案时明确为改写，候选采用后才替换", async () => {
    const task = makeTask({ content_id: "ai-001", source: { yingxu: { revision: 0 } } });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      return jobProtocol({ candidate: "AI 生成文案" }, "project.script_candidate")(url)
        || (url.includes("yingxu-script-candidate") ? jobResponse("project.script_candidate", "queued", undefined, {}, 202)
        : new Response(JSON.stringify(task), { status: 200 }));
    }));
    render(<CreateOriginal onCreated={vi.fn()} />);
    expect(screen.getByRole("button", { name: "根据叙事方向生成候选文案" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/正式文案/), { target: { value: "已有文案" } });
    expect(screen.getByRole("button", { name: "根据叙事方向改写当前文案" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/正式文案/), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/叙事方向/), { target: { value: "真实叙事方向" } });
    await userEvent.click(screen.getByRole("button", { name: "根据叙事方向生成候选文案" }));
    expect(await screen.findByLabelText("AI 候选稿")).toHaveValue("AI 生成文案");
    await userEvent.click(screen.getByRole("button", { name: "采用为正式文案" }));
    expect(screen.getByLabelText(/正式文案/)).toHaveValue("AI 生成文案");
  });

  it("项目列表未刷新时直接从原项目接口恢复页面", async () => {
    const task = makeTask({ content_id: "direct-001", title: "直接恢复项目" });
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify(task), { status: 200 }));
    vi.stubGlobal("fetch", request);
    render(<MemoryRouter initialEntries={["/projects/original/direct-001"]}><Routes><Route path="/projects/original/:id" element={<OriginalProject />} /></Routes></MemoryRouter>);
    expect(await screen.findByText(/direct-001 · 直接恢复项目/)).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith("/api/tasks/direct-001", expect.anything());
  });

  it("未上传真人旁白时不能生成词级时间码或继续", () => {
    render(<NarrationStage task={makeTask()} snapshot={makeSnapshot()} update={vi.fn()} save={vi.fn()} onBack={vi.fn()} onNext={vi.fn()} />);
    expect(screen.getByRole("button", { name: "生成词级时间码（必需）" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "确认旁白与时长 →" })).toBeDisabled();
  });

  it("只有真实适配版本存在时才允许确认音乐", async () => {
    const voice = makeFile(10, "audio");
    const originalMusic = makeFile(11, "audio");
    const adapted = makeFile(12, "audio", { adapted_from: 11, duration_seconds: 4 });
    const task = makeTask({ files: [voice, originalMusic, adapted] });
    const props = { task, update: vi.fn(), save: vi.fn(), onBack: vi.fn(), onNext: vi.fn() };
    const { rerender } = render(<MusicStage {...props} snapshot={makeSnapshot({ voiceFileId: 10, bgmFileId: 11 })} />);
    expect(screen.getByRole("button", { name: "确认适配效果" })).toBeDisabled();
    rerender(<MusicStage {...props} snapshot={makeSnapshot({ voiceFileId: 10, bgmFileId: 12, musicAdaptedFileId: 12 })} />);
    const confirm = screen.getByRole("button", { name: "确认适配效果" });
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    expect(props.update).toHaveBeenCalledWith(expect.objectContaining({ musicConfirmed: true }));
  });

  it("Kimi 生成配乐后选择新的真实音频文件", async () => {
    const voice = makeFile(10, "audio");
    const generated = makeFile(12, "audio", { provider: "kimi_cli", renderer: "local_score_synth" });
    const resultTask = makeTask({ files: [voice, generated] });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      return jobProtocol(resultTask, "project.music_generate")(url)
        || (url.includes("music-generate") ? jobResponse("project.music_generate", "queued", undefined, {}, 202)
        : new Response(JSON.stringify(resultTask), { status: 200 }));
    }));
    const props = { task: makeTask({ files: [voice] }), update: vi.fn(), save: vi.fn().mockResolvedValue(makeTask()), onBack: vi.fn(), onNext: vi.fn() };
    render(<MusicStage {...props} snapshot={makeSnapshot({ voiceFileId: 10, musicDirection: "平静" })} />);
    await userEvent.click(screen.getByRole("button", { name: "✦ AI 生成配乐（Kimi）" }));
    await waitFor(() => expect(props.update).toHaveBeenCalledWith(expect.objectContaining({ bgmFileId: 12, musicConfirmed: false })));
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("music-generate"), expect.anything());
  });

  it("卡片可直接删除分镜，确认前不修改；单镜生成只在编辑或批量区", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ templates: [] }), { status: 200 })));
    const first = { id: "a", title: "第一镜", text: "A", desc: "A", duration: 1, source: "Remotion 代码" };
    const second = { id: "b", title: "第二镜", text: "B", desc: "B", duration: 1, source: "Remotion 代码" };
    const update = vi.fn();
    render(<StoryboardStage task={makeTask()} snapshot={makeSnapshot({ shots: [first, second] })} update={update} save={vi.fn()} onBack={vi.fn()} onNext={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "AI 写代码并生成此镜" })).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "删除分镜" })[0]);
    expect(screen.getByText("仅移除分镜，已有素材和生成文件保留")).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "确认删除分镜" }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ shots: [second] }));
  });

  it("AI 分镜先作为候选展示，采用后才保留旧分镜并替换", async () => {
    const oldShot = { id: "old", title: "旧分镜", text: "旧文案", desc: "旧画面", duration: 2, source: "Remotion 代码" };
    const newShot = { id: "new", title: "新分镜", text: "正式文案", desc: "代码信息图", duration: 2, source: "Remotion 代码", timing_source: "word_transcript" };
    const task = makeTask({ source: { yingxu: { revision: 3 } } });
    const update = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      const candidate = { candidate: { shots: [newShot], style_summary: "自定义风格", alignment: "estimated_transcript_mismatch", transcript_similarity: 0.7563 } };
      return jobProtocol(candidate, "project.director_candidate")(url)
        || (url.includes("video-templates") ? new Response(JSON.stringify({ templates: [] }), { status: 200 })
        : jobResponse("project.director_candidate", "queued", undefined, {}, 202));
    }));
    const props = { task, snapshot: makeSnapshot({ style: "warm", transcript: { words: [{ text: "正式文案", start: 0, end: 2 }] }, shots: [oldShot] }), update, save: vi.fn().mockResolvedValue(task), onBack: vi.fn(), onNext: vi.fn() };
    render(<StoryboardStage {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "AI 生成分镜方案" }));
    expect(await screen.findByText("候选分镜方案 · 尚未采用")).toBeInTheDocument();
    expect(screen.getByText(/本候选按文案估算时长，未声称真实词级对齐/)).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "采用这套分镜" }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ shots: [expect.objectContaining(newShot)], storyboardHistory: [[oldShot]] }));
  });

  it("分镜生成失败时错误显示在操作卡片内", async () => {
    const task = makeTask({ source: { yingxu: { revision: 3 } } });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      if (url.endsWith("/project-jobs")) return new Response(JSON.stringify({ jobs: [] }), { status: 200 });
      if (url.includes("video-templates")) return new Response(JSON.stringify({ templates: [] }), { status: 200 });
      return new Response(JSON.stringify({ error: { message: "词级时间码的起止时间无效，请重新生成" } }), { status: 422 });
    }));
    render(<StoryboardStage task={task} snapshot={makeSnapshot({ style: "warm", transcript: { words: [{ text: "正式文案", start: 0, end: 2 }] } })} update={vi.fn()} save={vi.fn().mockResolvedValue(task)} onBack={vi.fn()} onNext={vi.fn()} />);
    const button = screen.getByRole("button", { name: "AI 生成分镜方案" });
    await userEvent.click(button);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("词级时间码的起止时间无效");
    expect(button.closest(".card")).toContainElement(alert);
  });

  it("创建自定义风格后把文字要求传给编导和 Remotion 代码 Agent", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ templates: [] }), { status: 200 })));
    const update = vi.fn();
    const props = { task: makeTask(), snapshot: makeSnapshot(), update, save: vi.fn(), onBack: vi.fn(), onNext: vi.fn() };
    render(<StoryboardStage {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "＋ 创建我的风格" }));
    fireEvent.change(screen.getByLabelText("风格名称"), { target: { value: "品牌科技风" } });
    fireEvent.change(screen.getByLabelText("画面与材质"), { target: { value: "深色背景与线框产品图" } });
    fireEvent.change(screen.getByLabelText("配色与字体"), { target: { value: "深蓝、白色，粗体无衬线" } });
    fireEvent.change(screen.getByLabelText("运动与转场"), { target: { value: "线框逐步绘制，平滑切换" } });
    await userEvent.click(screen.getByRole("button", { name: "保存并使用风格" }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ style: expect.stringMatching(/^custom:/), effectPrompt: expect.stringContaining("线框逐步绘制"), customStyles: [expect.objectContaining({ name: "品牌科技风" })] }));
  });

  it("Kimi 读取参考图后把可编辑分析结果汇入风格提示", async () => {
    const analysis = { name: "清线寓言", visualStyle: "AI 细轮廓与大面积留白", writingStyle: "克制表达", avoid: "避免塑料质感", palette: "#f2e6ce", typography: "AI 无衬线", motion: "AI 线条逐步绘制", visualAnalyzedFileId: 42 };
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      return jobProtocol(analysis, "project.style_reference_analysis")(url)
        || (url.includes("video-templates") ? new Response(JSON.stringify({ templates: [] }), { status: 200 })
        : url.includes("style-reference-analysis") ? jobResponse("project.style_reference_analysis", "queued", undefined, {}, 202)
        : new Response(JSON.stringify(makeFile(42, "asset")), { status: 200 }));
    }));
    const update = vi.fn();
    render(<StoryboardStage task={makeTask()} snapshot={makeSnapshot()} update={update} save={vi.fn()} onBack={vi.fn()} onNext={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "＋ 创建我的风格" }));
    fireEvent.change(screen.getByLabelText("风格名称"), { target: { value: "清线寓言" } });
    fireEvent.change(screen.getByLabelText("画面与材质"), { target: { value: "细轮廓" } });
    fireEvent.change(screen.getByLabelText("上传参考图片"), { target: { files: [new File(["image"], "reference.png", { type: "image/png" })] } });
    await userEvent.click(await screen.findByRole("button", { name: "Kimi 分析参考图" }));
    expect(await screen.findByText("Kimi 已分析图片 #42；请检查并编辑分析结果后再保存。")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "保存并使用风格" }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ effectPrompt: expect.stringContaining("AI 细轮廓与大面积留白"), customStyles: [expect.objectContaining({ visualAnalyzedFileId: 42, writingStyle: "克制表达" })] }));
  });

  it("没有分镜时可以直接手工新增，不必返回旧编辑器", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ templates: [] }), { status: 200 })));
    const update = vi.fn();
    render(<StoryboardStage task={makeTask()} snapshot={makeSnapshot()} update={update} save={vi.fn()} onBack={vi.fn()} onNext={vi.fn()} />);
    await userEvent.click(screen.getAllByRole("button", { name: "＋ 手工新增分镜" })[0]);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ shots: [expect.objectContaining({ source: "Remotion 代码", title: "镜头 1" })] }));
  });

  it("原创连续样片只渲染一次，且不重复逐镜生成", async () => {
    const task = makeTask({ source: { yingxu: { revision: 3 } } });
    const snapshot = makeSnapshot({ shots: [{ id: "a", title: "镜头 A", text: "A", desc: "A", duration: 1, source: "ai_video", fileId: 10, confirmed: true }] });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      return jobProtocol(makeFile(20), "project.render_preview")(url)
        || (url.includes("yingxu-render") ? jobResponse("project.render_preview", "queued", undefined, {}, 202)
        : new Response(JSON.stringify({}), { status: 200 }));
    }));
    render(<SampleStage task={task} snapshot={snapshot} update={vi.fn()} save={vi.fn().mockResolvedValue(task)} continuousOnly requireConfirmed />);
    await userEvent.click(screen.getByRole("button", { name: "生成连续样片" }));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(call => String(call[0]).includes("project-jobs/job-1"))).toHaveLength(1), { timeout: 3000 });
    const renderCall = vi.mocked(fetch).mock.calls.find(call => String(call[0]).includes("yingxu-render"));
    expect(renderCall).toBeDefined();
    expect(vi.mocked(fetch).mock.calls.filter(call => String(call[0]).includes("yingxu-render"))).toHaveLength(1);
    const body = JSON.parse(String(renderCall?.[1]?.body));
    expect(body).toEqual({ revision: 3, preview: true });
  });

  it("多镜样片逐条真实生成，全部通过才算完成", async () => {
    const task = makeTask({ source: { yingxu: { revision: 3 } } });
    const snapshot = makeSnapshot({ shots: [
      { id: "a", title: "镜头 A", text: "A", desc: "A", duration: 1, source: "Remotion 代码" },
      { id: "b", title: "镜头 B", text: "B", desc: "B", duration: 1, source: "Remotion 代码" },
    ] });
    const update = vi.fn();
    let id = 20;
    const completed: ProjectFile[] = [];
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      if (url.endsWith("/project-jobs")) return new Response(JSON.stringify({ jobs: [] }), { status: 200 });
      if (url.includes("/project-jobs/")) return jobResponse("project.render_preview", "succeeded", completed.at(-1));
      if (url.includes("yingxu-render")) {
        completed.push(makeFile(id++));
        return jobResponse("project.render_preview", "queued", undefined, {}, 202);
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }));
    render(<SampleStage task={task} snapshot={snapshot} update={update} save={vi.fn().mockResolvedValue(task)} />);
    await userEvent.click(screen.getByLabelText("镜头 A"));
    await userEvent.click(screen.getByLabelText("镜头 B"));
    await userEvent.click(screen.getByRole("button", { name: "生成样片" }));
    await waitFor(() => expect(applyUpdate(update, snapshot).sampleFileIds).toEqual([20, 21]), { timeout: 3000 });
    expect(applyUpdate(update, snapshot).sampleApprovedFileIds).toEqual([]);
    expect(sampleApproved({ ...snapshot, sampleFileIds: [20, 21], sampleApprovedFileIds: [20] })).toBe(false);
    expect(sampleApproved({ ...snapshot, sampleFileIds: [20, 21], sampleApprovedFileIds: [20, 21] })).toBe(true);
  });
});

describe("词级时间码后台进度", () => {
  it("显示真实转写百分比并在完成后保存词语", async () => {
    let finish: (value: Response) => void = () => undefined;
    const pending = new Promise<Response>(resolve => { finish = resolve; });
    const transcriptResult = (status: string, progress: number, result?: unknown) => new Response(JSON.stringify({
      id: "job-1", kind: "project.transcript", aggregate_id: "project-1", status,
      stage: status === "running" ? "transcribing" : status, progress,
      input: { payload: { file_id: 10, revision: 0 } }, result,
    }), { status: status === "queued" ? 202 : 200 });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      if (url.endsWith("/project-jobs")) return new Response(JSON.stringify({ jobs: [] }), { status: 200 });
      if (url.endsWith("/transcript")) return transcriptResult("queued", 0);
      if (url.endsWith("/project-jobs/job-1")) {
        if (vi.mocked(fetch).mock.calls.filter(call => String(call[0]).endsWith("/project-jobs/job-1")).length === 1) return transcriptResult("running", 0.5);
        return pending;
      }
      throw new Error("unexpected request " + url);
    }));
    const update = vi.fn();
    const task = makeTask({ files: [makeFile(10, "audio")] });
    render(<NarrationStage task={task} snapshot={makeSnapshot({ voiceFileId: 10 })} update={update} save={vi.fn().mockResolvedValue(task)} onBack={vi.fn()} onNext={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "生成词级时间码（必需）" }));
    await waitFor(() => expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50"), { timeout: 3000 });
    expect(screen.getByText(/词级时间码 · 转写中 · 50%/)).toBeInTheDocument();
    finish(transcriptResult("succeeded", 1, { words: [{ text: "真实", start: 0, end: 0.4 }] }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ transcript: expect.objectContaining({ words: [{ text: "真实", start: 0, end: 0.4 }] }) })));
  });
});

describe("对标报告与逐镜版本", () => {
  it("新建对标不要求使用边界", () => {
    render(<CreateBenchmark onCreated={vi.fn()} />);
    expect(screen.queryByLabelText(/使用边界/)).not.toBeInTheDocument();
    expect(screen.getByText("选择参考视频")).toBeInTheDocument();
  });

  it("无音轨时展示真实画面字幕而不是未识别旁白", () => {
    const reference = makeFile(1);
    const snapshot = makeSnapshot({
      workflow_stage: 1,
      transcript_runs: 0,
      benchmark_report: { source_file_id: 1, duration_seconds: 8, transcript_status: "not_applicable", subtitle_status: "succeeded", scene_detection: "ffmpeg_scene_0.25" },
      shots: [{ id: "scene-1", title: "镜头 01", text: "", subtitle_text: "真实画面字幕", desc: "人工说明", visual_observation: "真实关键帧", duration: 2, source: "reference", original_start_seconds: 0, original_end_seconds: 2 }],
    });
    render(<ReportStage task={makeTask({ files: [reference] })} snapshot={snapshot} update={vi.fn()} onBack={vi.fn()} onNext={vi.fn()} />);
    expect(screen.getByText("画面字幕：真实画面字幕")).toBeInTheDocument();
    expect(screen.getByText("旁白：不适用")).toBeInTheDocument();
    expect(screen.queryByText(/未识别到文本/)).not.toBeInTheDocument();
    expect(screen.queryByText(/使用边界/)).not.toBeInTheDocument();
  });

  it("导入 ZIP 后把 Kimi 识别结果设为当前风格", async () => {
    const imported = { id: "art-04", name: "清线寓言", version: "1.0.0", description: "清晰细轮廓", visualStyle: "清晰细轮廓", writingStyle: "克制、冷幽默", avoid: "避免塑料质感", palette: "米色、绿色", typography: "无衬线", motion: "克制揭示", referenceFileIds: [], sourceZipFileId: 50 };
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      return jobProtocol(imported, "project.style_import")(url)
        || (url.includes("video-templates") ? new Response(JSON.stringify({ templates: [] }), { status: 200 })
        : url.includes("yingxu-files") ? new Response(JSON.stringify(makeFile(50, "asset")), { status: 201 })
        : url.includes("style-import") ? jobResponse("project.style_import", "queued", undefined, {}, 202)
        : Promise.reject(new Error("unexpected request " + url)));
    }));
    const update = vi.fn();
    const snapshot = makeSnapshot({
      workflow_stage: 2,
      benchmark_report: { source_file_id: 1 },
      shots: [{ id: "scene-1", title: "镜头 01", text: "", desc: "原画面", duration: 2, source: "reference" }],
    });
    render(<ReplacementStage task={makeTask({ files: [makeFile(1)] })} snapshot={snapshot} update={update} save={vi.fn()} onBack={vi.fn()} onNext={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("导入风格 ZIP"), { target: { files: [new File(["zip"], "ART-04-style.zip", { type: "application/zip" })] } });

    await waitFor(() => expect(applyUpdate(update, snapshot).customStyles).toEqual([imported]), { timeout: 3000 });
    const patch = update.mock.calls.at(-1)?.[0];
    expect(patch.customStyles).toEqual([imported]);
    expect(patch.style).toBe("custom:art-04");
    expect(patch.effectPrompt).toContain("清晰细轮廓");
    expect(patch.effectPrompt).toContain("避免塑料质感");
    expect(patch.customStyles[0].writingStyle).toBe("克制、冷幽默");
  });

  it("批量生成前可选择内置或自定义风格", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ templates: [{ key: "minimal", name: "极简线条", category: "信息图", status: "stable", preview_url: "/preview.png", description: "线条与留白" }] }), { status: 200 })));
    const snapshot = makeSnapshot({
      workflow_stage: 2,
      benchmark_report: { source_file_id: 1, duration_seconds: 2, transcript_status: "not_applicable", scene_detection: "ffmpeg_scene_0.25" },
      shots: [{ id: "scene-1", title: "镜头 01", text: "原旁白", desc: "原画面说明", duration: 2, source: "reference", original_start_seconds: 0, original_end_seconds: 2 }],
    });
    render(<ReplacementStage task={makeTask({ files: [makeFile(1)] })} snapshot={snapshot} update={vi.fn()} save={vi.fn()} onBack={vi.fn()} onNext={vi.fn()} />);
    expect(await screen.findByText(/确定画风/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "＋ 创建我的风格" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /极简线条/ })).toBeInTheDocument();
  });

  it("重新生成时清除当前画面引用并保留历史 AI 版本", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      return jobProtocol(makeFile(99), "project.ai_video")(url)
        || (url.includes("ai-video") ? jobResponse("project.ai_video", "queued", undefined, {}, 202)
        : new Response(JSON.stringify({}), { status: 200 }));
    }));
    const save = vi.fn().mockResolvedValue(makeTask({ source: { yingxu: { revision: 7 } } }));
    const update = vi.fn();
    const files = [makeFile(1), makeFile(12)];
    const snapshot = makeSnapshot({
      benchmark_report: { source_file_id: 1 },
      shots: [{ id: "scene-1", title: "镜头 01", text: "原旁白", desc: "原画面说明", duration: 2, source: "ai_video", fileId: 12, aiCandidateFileIds: [12] }],
    });
    render(<ShotEditor task={makeTask({ files })} snapshot={snapshot} files={files} selected={0} update={update} save={save} onClose={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "✦ AI 生成新版本（Kimi + Remotion）" }));

    await waitFor(() => expect(save).toHaveBeenCalled());
    const generationSnapshot = save.mock.calls[0][0] as ProjectSnapshot;
    expect(generationSnapshot.shots[0]).toEqual(expect.objectContaining({ source: "Remotion 代码", desc: "原画面说明", fileId: undefined }));
    await waitFor(() => expect(applyUpdate(update, snapshot).shots[0]).toEqual(expect.objectContaining({ source: "ai_video", fileId: 99, aiCandidateFileIds: [12, 99] })));
  });

  it("点击报告卡片跳转到该镜真实开始时间", async () => {
    const play = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: play });
    const reference = makeFile(1);
    const snapshot = makeSnapshot({
      workflow_stage: 1,
      transcript_runs: 1,
      benchmark_report: { source_file_id: 1, usage_boundary: "本人制作", duration_seconds: 8, transcript_status: "succeeded", scene_detection: "ffmpeg_scene_0.25" },
      shots: [{ id: "scene-1", title: "镜头 01", text: "真实转写", desc: "人工说明", visual_observation: "真实关键帧", duration: 2, source: "reference", original_start_seconds: 3.5, original_end_seconds: 5.5 }],
    });
    render(<ReportStage task={makeTask({ files: [reference] })} snapshot={snapshot} update={vi.fn()} onBack={vi.fn()} onNext={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "镜头 1，跳转到 3.5 秒" }));
    expect(screen.getByLabelText("拆解报告完整视频")).toHaveProperty("currentTime", 3.5);
    expect(play).toHaveBeenCalled();
  });

  it("原片信息只读，用户上传版本可独立切换", () => {
    const update = vi.fn();
    const files = [makeFile(1), makeFile(2), makeFile(3)];
    const snapshot = makeSnapshot({
      workflow_stage: 2,
      benchmark_report: { source_file_id: 1, usage_boundary: "本人制作", duration_seconds: 1, transcript_status: "not_applicable", scene_detection: "ffmpeg_scene_0.25" },
      shots: [{ id: "scene-1", title: "镜头 01", text: "原旁白", desc: "原说明", duration: 1, source: "user_upload", fileId: 2, uploadedFileIds: [2, 3], original_start_seconds: 0, original_end_seconds: 1, audio_source: "original", duration_choice: "original" }],
    });
    render(<ShotEditor task={makeTask({ files })} snapshot={snapshot} files={files} selected={0} update={update} save={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("原片时间码保持不变，原片信息只读。")).toBeInTheDocument();
    expect(screen.getByText("原片旁白：原旁白")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("用户上传版本"), { target: { value: "3" } });
    const patch = update.mock.calls.at(-1)?.[0];
    expect(patch.shots[0]).toEqual(expect.objectContaining({ fileId: 3, source: "user_upload", confirmed: false }));
  });

  it("短视频未选择补足方式、替换旁白缺少音频时不能确认", () => {
    const file = makeFile(2, "video", { duration_seconds: 1 });
    const base = { id: "one", title: "镜头", text: "", desc: "", duration: 4, source: "user_upload", fileId: 2, duration_choice: "original" as const, audio_source: "mute" as const };
    expect(shotReady(base, [file])).toBe(false);
    expect(shotReady({ ...base, fill_method: "freeze" }, [file])).toBe(true);
    expect(shotReady({ ...base, duration: 1, audio_source: "replace" }, [file])).toBe(false);
  });
});

describe("AI 旁白候选与恢复", () => {
  const candidate = { candidate: "清理后的旁白", source_text: "原始旁白", source_file_id: 10, revision: 2, audio_generated: false };

  it("生成候选并由用户采用，保留当前音频、旧文本和旧时间码", async () => {
    const task = makeTask({ files: [makeFile(10, "audio")], source: { yingxu: { revision: 2 } } });
    const snapshot = makeSnapshot({
      voiceFileId: 10,
      narrationText: "原始旁白",
      transcript: { words: [{ text: "原始旁白", start: 0, end: 1 }], status: "succeeded" },
    });
    const update = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      return jobProtocol(candidate, "project.narration_candidate")(url)
        || (url.includes("yingxu-narration-candidate") ? jobResponse("project.narration_candidate", "queued", undefined, {}, 202)
        : new Response(JSON.stringify({}), { status: 200 }));
    }));
    render(<NarrationStage task={task} snapshot={snapshot} update={update} save={vi.fn().mockResolvedValue(task)} onBack={vi.fn()} onNext={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "✦ AI 生成旁白修改稿" }));
    expect(await screen.findByLabelText("AI 旁白修改候选")).toHaveValue("清理后的旁白");
    expect(screen.getByLabelText("当前旁白")).toHaveAttribute("src", "/api/files/10/media");
    expect(screen.getByLabelText("当前旁白修改稿")).toHaveValue("原始旁白");
    await userEvent.click(screen.getByRole("button", { name: "采用修改稿，保留当前音频" }));

    const saved = applyUpdate(update, snapshot);
    expect(saved.narrationText).toBe("清理后的旁白");
    expect(saved.voiceFileId).toBe(10);
    expect(saved.manuscript.text).toBe("正式文案");
    expect(saved.transcript?.words).toHaveLength(1);
    expect(saved.transcriptStale).toBe(true);
    expect(saved.narrationVersions[0]).toEqual(expect.objectContaining({ text: "原始旁白", voiceFileId: 10 }));
    expect(saved.narrationVersions[0].transcript.words).toHaveLength(1);
  });

  it("重开页面恢复同版本候选，但不重放旧 revision 候选", async () => {
    const recovered = await jobResponse("project.narration_candidate", "succeeded", candidate, { revision: 2 }).json();
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify({ jobs: [recovered] }), { status: 200 })));
    const task = makeTask({ files: [makeFile(10, "audio")], source: { yingxu: { revision: 2 } } });
    const props = { snapshot: makeSnapshot({ voiceFileId: 10 }), update: vi.fn(), save: vi.fn().mockResolvedValue(task), onBack: vi.fn(), onNext: vi.fn() };
    const first = render(<NarrationStage {...props} task={task} />);
    expect(await screen.findByLabelText("AI 旁白修改候选")).toHaveValue("清理后的旁白");
    first.unmount();

    render(<NarrationStage {...props} task={makeTask({ files: task.files, source: { yingxu: { revision: 3 } } })} />);
    await screen.findByText(/AI 旁白修改稿 · 已完成/);
    expect(screen.queryByLabelText("AI 旁白修改候选")).not.toBeInTheDocument();
  });
});

describe("应用内 Remotion 时间线与旧交付关联", () => {
  it("使用真实分镜编辑时长，保留旧文件并使旧验收失效", async () => {
    const task = makeTask({ source: { yingxu: { revision: 4 } } });
    const snapshot = makeSnapshot({
      shots: [
        { id: "a", title: "第一镜", text: "A", desc: "A", duration: 2, source: "Remotion 代码" },
        { id: "b", title: "第二镜", text: "B", desc: "B", duration: 3, source: "Remotion 代码" },
      ],
      sampleFileIds: [11], sampleApprovedFileIds: [11], sampleApprovedFileId: 11,
      finalFileId: 22, finalApprovedFileId: 22, musicConfirmed: true,
    });
    const update = vi.fn();
    const save = vi.fn().mockResolvedValue(task);
    render(<RemotionTimeline task={task} snapshot={snapshot} files={[]} update={update} save={save} />);
    expect(screen.getByText(/总长 5.00 秒/)).toBeInTheDocument();
    expect(document.querySelector("iframe")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "时间线镜头 2" }));
    fireEvent.change(screen.getByLabelText("镜头时长（秒）"), { target: { value: "4" } });

    const edited = applyUpdate(update, snapshot);
    expect(edited.shots[1].duration).toBe(4);
    expect(edited.sampleFileIds).toEqual([11]);
    expect(edited.finalFileId).toBe(22);
    expect(edited.sampleApprovedFileIds).toEqual([]);
    expect(edited.sampleApprovedFileId).toBeUndefined();
    expect(edited.finalApprovedFileId).toBeUndefined();
    expect(edited.musicConfirmed).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "保存时间线修改" }));
    expect(save).toHaveBeenCalled();
  });

  it("旧成片、下载和原审核批次保持关联，推送不等于公开发布", async () => {
    const final = makeFile(20, "video");
    const task = makeTask({
      files: [final],
      source: {
        yingxu: { revision: 4 },
        yingxu_handoff: { file_id: 20, review_batch_id: "review_old" },
      },
    });
    const snapshot = makeSnapshot({
      shots: [{ id: "a", title: "镜头", text: "A", desc: "A", duration: 2, source: "Remotion 代码" }],
      finalFileId: 20,
      finalApprovedFileId: 20,
    });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      if (url.endsWith("/project-jobs")) return new Response(JSON.stringify({ jobs: [] }), { status: 200 });
      return new Response(JSON.stringify(task), { status: 200 });
    }));
    render(<MemoryRouter initialEntries={["/"]}><Routes><Route path="/" element={<FinalStage task={task} snapshot={snapshot} update={vi.fn()} save={vi.fn().mockResolvedValue(task)} onBack={vi.fn()} />} /><Route path="/review" element={<div>进入原审核批次 review_old</div>} /></Routes></MemoryRouter>);
    expect(screen.getByLabelText("当前项目成片")).toHaveAttribute("src", "/api/files/20/media");
    expect(screen.getByRole("link", { name: "下载成片" })).toHaveAttribute("href", "/api/files/20/media?download=1");
    expect(screen.getByText(/推送发布中心不等于公开发布/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "推送到发布中心" }));
    expect(await screen.findByText("进入原审核批次 review_old")).toBeInTheDocument();
    const handoff = vi.mocked(fetch).mock.calls.find(call => String(call[0]).includes("yingxu-handoff"));
    expect(JSON.parse(String(handoff?.[1]?.body))).toEqual({ file_id: 20, revision: 4 });
  });
});
