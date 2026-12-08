import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useApp } from "../../AppContext";
import { api, jsonOptions } from "../../lib/api";
import { Badge, Button, Card, Empty, Modal, PageHeader } from "../../components/ui";
import type { Task } from "../../lib/types";
import { initialSnapshot, sampleApproved, useProjectJob, useProjectTask, useVideoProject, type ProjectFile, type ProjectShot, type ProjectSnapshot } from "./useVideoProject";
import { FinalStage, Help, MediaSummary, MusicStage, ProjectJobStatus, SampleStage, StageNavigation, StyleLibrary, UploadButton, UploadPanel, uploadProjectFile } from "./ProjectShared";
import "./video-projects.css";

type SnapshotUpdate = (patch: Partial<ProjectSnapshot> | ((value: ProjectSnapshot) => ProjectSnapshot)) => void;
type Snapshot = ReturnType<typeof initialSnapshot>;

const resetProduction: Partial<ProjectSnapshot> = {
  musicConfirmed: false,
  sampleFileIds: [],
  sampleApprovedFileIds: [],
  sampleApprovedFileId: undefined,
  finalApprovedFileId: undefined,
};

function originalSnapshot(form: { direction: string; text: string; platforms: string[]; aspect: string }, stage: number, versions: { text: string; created_at?: string }[] = []): ProjectSnapshot {
  return {
    workflow_stage: stage,
    manuscript: { title: form.direction.trim().slice(0, 60) || "原创项目", text: form.text, versions },
    direction: form.direction,
    target_platforms: form.platforms,
    aspect: form.aspect,
    format: form.aspect === "1920x1080" ? "1920 × 1080 · 横屏" : "1080 × 1920 · 竖屏",
    rhythm: "旁白驱动",
    shots: [],
  };
}

export function CreateOriginal({ onCreated }: { onCreated: (task: Task) => void }) {
  const { refresh } = useApp();
  const [form, setForm] = useState({ direction: "", text: "", platforms: [] as string[], aspect: "" });
  const [custom, setCustom] = useState({ width: "", height: "" });
  const [createdTask, setCreatedTask] = useState<Task>();
  const [candidate, setCandidate] = useState("");
  const [versions, setVersions] = useState<{ text: string; created_at?: string }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const scriptJob = useProjectJob<{ candidate: string }>(createdTask?.content_id, "project.script_candidate", result => setCandidate(result.candidate), Number(createdTask?.source?.yingxu?.revision || 0));

  function aspectValue() {
    return form.aspect === "other" ? `${Number(custom.width)}x${Number(custom.height)}` : form.aspect;
  }

  function validate() {
    const missing = [];
    if (!form.text.trim()) missing.push("文案");
    if (!form.platforms.length) missing.push("目标平台");
    if (!form.aspect) missing.push("画幅");
    if (form.aspect === "other" && (!(Number(custom.width) > 0) || !(Number(custom.height) > 0))) missing.push("自定义画幅宽度和高度");
    if (missing.length) { setError(`请填写或选择：${missing.join("、")}`); return false; }
    return true;
  }

  async function ensureProject(stage: number) {
    let task = createdTask;
    if (!task) {
      task = await api<Task>("/api/tasks", jsonOptions("POST", {
        title: form.direction.trim().slice(0, 60) || "原创项目",
        content: form.text,
        source_type: "original",
        direction: form.direction,
        target_platforms: form.platforms,
        aspect: aspectValue() || "1080x1920",
      }));
    }
    const saved = await api<Task>(`/api/tasks/${task.content_id}/yingxu`, jsonOptions("PUT", {
      revision: task.source?.yingxu?.revision || 0,
      snapshot: originalSnapshot({ ...form, aspect: aspectValue() }, stage, versions),
    }));
    setCreatedTask(saved);
    return saved;
  }

  async function suggest() {
    if (!form.direction.trim()) { setError("请先填写叙事方向，再生成或改写文案"); return; }
    setBusy(true); setError("");
    try {
      const task = await ensureProject(0);
      await scriptJob.startAndWait(`/api/tasks/${task.content_id}/yingxu-script-candidate`, { revision: task.source?.yingxu?.revision || 0 }, task.content_id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "AI 建议生成失败"); }
    finally { setBusy(false); }
  }

  async function create() {
    if (!validate()) return;
    setBusy(true); setError("");
    try {
      const task = await ensureProject(1);
      await refresh();
      onCreated(task);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "创建失败"); }
    finally { setBusy(false); }
  }

  return <Card>
    <div className="card-head"><div><h2>文案创作 <Help title="创作路径"><p>文案与方向：可手写完整文案，也可由 AI 按叙事方向生成。</p><p>真人旁白：上传、修改并确定时长。</p><p>音乐与画面：先音乐，再逐场制作画面。</p></Help></h2><p className="sub">可直接粘贴完整文案，也可只填写叙事方向生成候选；候选采用后才成为正式文案。</p></div><Badge>当前步骤</Badge></div>
    <div className="video-project-field"><label className="video-project-field-label" htmlFor="direction">叙事方向 <span className="quiet">AI 生成时必填</span></label><textarea id="direction" className="textarea" value={form.direction} onChange={event => setForm({ ...form, direction: event.target.value })} placeholder="想对谁说？希望观众感受到什么？" /></div>
    <div className="video-project-field"><label className="video-project-field-label" htmlFor="script">正式文案 <span className="video-project-required">*</span> <span className="quiet">可手写或由 AI 生成</span></label><div className="video-project-actions"><Button size="small" disabled={busy || scriptJob.busy} onClick={() => void suggest()}>{scriptJob.busy ? "后台生成候选中…" : form.text.trim() ? "根据叙事方向改写当前文案" : "根据叙事方向生成候选文案"}</Button></div><textarea id="script" className="textarea" value={form.text} onChange={event => setForm({ ...form, text: event.target.value })} placeholder="在这里粘贴完整文案，或留空后由 AI 生成…" /></div>
    <ProjectJobStatus job={scriptJob.job} label="AI 文案" error={scriptJob.error} />
    {candidate && <div className="video-project-original"><strong>AI 候选稿 · 尚未采用</strong><textarea className="textarea" aria-label="AI 候选稿" value={candidate} onChange={event => setCandidate(event.target.value)} /><div className="video-project-actions"><Button onClick={() => { setVersions(form.text.trim() ? [...versions, { text: form.text, created_at: new Date().toISOString() }] : versions); setForm({ ...form, text: candidate }); setCandidate(""); }}>采用为正式文案</Button><Button onClick={() => setCandidate("")}>保留当前文案</Button></div></div>}
    <fieldset className="video-project-field"><legend className="video-project-field-label">目标平台 <span className="video-project-required">*</span> <span className="quiet">可多选</span></legend><div className="video-project-actions">{["抖音", "B站", "视频号", "小红书"].map(platform => <label key={platform}><input type="checkbox" checked={form.platforms.includes(platform)} onChange={event => setForm({ ...form, platforms: event.target.checked ? [...form.platforms, platform] : form.platforms.filter(item => item !== platform) })} />{platform}</label>)}</div></fieldset>
    <fieldset className="video-project-field"><legend className="video-project-field-label">画幅 <span className="video-project-required">*</span> <span className="quiet">单选</span></legend><div className="video-project-actions">{[["1920x1080", "横屏 16:9 · 1920 × 1080"], ["1080x1920", "竖屏 9:16 · 1080 × 1920"], ["other", "其他"]].map(([value, label]) => <label key={value}><input type="radio" name="aspect" checked={form.aspect === value} onChange={() => setForm({ ...form, aspect: value })} />{label}</label>)}</div>{form.aspect === "other" && <div className="video-project-actions"><input className="input" type="number" min="1" aria-label="自定义画幅宽度" placeholder="宽度（px）" value={custom.width} onChange={event => setCustom({ ...custom, width: event.target.value })} /><input className="input" type="number" min="1" aria-label="自定义画幅高度" placeholder="高度（px）" value={custom.height} onChange={event => setCustom({ ...custom, height: event.target.value })} /></div>}</fieldset>
    {error && <p className="video-project-error" role="alert">{error}</p>}
    <Button variant="primary" disabled={busy || scriptJob.busy} onClick={() => void create()}>{busy ? "正在保存方案…" : "确认方案，进入视频生成 →"}</Button>
  </Card>;
}

function ManuscriptStage({ task, snapshot, update, save, onNext }: { task: Task; snapshot: Snapshot; update: SnapshotUpdate; save: () => Promise<Task>; onNext: () => void }) {
  const [candidate, setCandidate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const manuscript = snapshot.manuscript;
  const scriptJob = useProjectJob<{ candidate: string }>(task.content_id, "project.script_candidate", result => setCandidate(result.candidate), Number(task.source?.yingxu?.revision || 0));

  function patch(values: Partial<ProjectSnapshot>) {
    update({ ...values, ...resetProduction, transcriptStale: true });
  }

  async function suggest() {
    if (!snapshot.direction?.trim()) { setError("请先填写叙事方向，再生成或改写文案"); return; }
    setBusy(true); setError("");
    try {
      const saved = await save();
      await scriptJob.startAndWait(`/api/tasks/${task.content_id}/yingxu-script-candidate`, { revision: saved.source?.yingxu?.revision || 0 });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "AI 建议生成失败"); }
    finally { setBusy(false); }
  }

  const valid = Boolean(manuscript.text.trim() && snapshot.target_platforms?.length && snapshot.aspect);
  return <Card>
    <div className="card-head"><div><h2>文案创作 <Help title="创作路径"><p>文案与方向：可手写完整文案，也可由 AI 按叙事方向生成。</p><p>真人旁白：上传、修改并确定时长。</p><p>音乐与画面：先音乐，再逐场制作画面。</p></Help></h2><p className="sub">可直接粘贴完整文案，也可只填写叙事方向生成候选；候选采用后才成为正式文案。</p></div><Badge>当前步骤</Badge></div>
    <p className="sub">{task.content_id} · {task.title}</p>
    <div className="video-project-field"><label className="video-project-field-label" htmlFor="existing-direction">叙事方向 <span className="quiet">AI 生成时必填</span></label><textarea id="existing-direction" className="textarea" value={snapshot.direction || ""} onChange={event => patch({ direction: event.target.value })} placeholder="想对谁说？希望观众感受到什么？" /></div>
    <div className="video-project-field"><label className="video-project-field-label" htmlFor="existing-script">正式文案 <span className="video-project-required">*</span> <span className="quiet">可手写或由 AI 生成</span></label><div className="video-project-actions"><Button size="small" disabled={busy || scriptJob.busy} onClick={() => void suggest()}>{scriptJob.busy ? "后台生成候选中…" : manuscript.text.trim() ? "根据叙事方向改写当前文案" : "根据叙事方向生成候选文案"}</Button></div><textarea id="existing-script" className="textarea video-project-manuscript" value={manuscript.text} onChange={event => patch({ manuscript: { ...manuscript, text: event.target.value } })} placeholder="在这里粘贴完整文案，或留空后由 AI 生成…" /></div>
    <ProjectJobStatus job={scriptJob.job} label="AI 文案" error={scriptJob.error} />
    {candidate && <div className="video-project-original"><strong>AI 候选稿 · 尚未采用</strong><textarea className="textarea" aria-label="AI 候选稿" value={candidate} onChange={event => setCandidate(event.target.value)} /><div className="video-project-actions"><Button onClick={() => { patch({ manuscript: { ...manuscript, text: candidate, versions: manuscript.text.trim() ? [...(manuscript.versions || []), { text: manuscript.text, created_at: new Date().toISOString() }] : (manuscript.versions || []) } }); setCandidate(""); }}>采用为正式文案</Button><Button onClick={() => setCandidate("")}>保留当前文案</Button></div></div>}
    <fieldset className="video-project-field"><legend className="video-project-field-label">目标平台 <span className="video-project-required">*</span> <span className="quiet">可多选</span></legend><div className="video-project-actions">{["抖音", "B站", "视频号", "小红书"].map(platform => <label key={platform}><input type="checkbox" checked={snapshot.target_platforms?.includes(platform) || false} onChange={event => patch({ target_platforms: event.target.checked ? [...(snapshot.target_platforms || []), platform] : (snapshot.target_platforms || []).filter(item => item !== platform) })} />{platform}</label>)}</div></fieldset>
    <fieldset className="video-project-field"><legend className="video-project-field-label">画幅 <span className="video-project-required">*</span> <span className="quiet">单选</span></legend><div className="video-project-actions"><select className="input" aria-label="画幅" value={snapshot.aspect || ""} onChange={event => patch({ aspect: event.target.value, format: event.target.value === "1920x1080" ? "1920 × 1080 · 横屏" : "1080 × 1920 · 竖屏" })}><option value="">请选择</option><option value="1920x1080">横屏 16:9 · 1920 × 1080</option><option value="1080x1920">竖屏 9:16 · 1080 × 1920</option>{snapshot.aspect && !["1920x1080", "1080x1920"].includes(snapshot.aspect) && <option value={snapshot.aspect}>其他 · {snapshot.aspect}</option>}</select></div></fieldset>
    {snapshot.transcriptStale && snapshot.transcript && <p className="video-project-note">文案已变化，进入下一步后需重新生成对应旁白的词级时间码。</p>}
    {error && <p className="video-project-error" role="alert">{error}</p>}
    <div className="video-project-actions"><Button variant="primary" disabled={!valid} onClick={onNext}>确认方案，进入视频生成 →</Button></div>
  </Card>;
}

type TranscriptResult = { words: { text: string; start: number; end: number }[] };
type NarrationCandidate = { candidate: string; source_text: string; source_file_id: number; audio_generated: false };

export function NarrationStage({ task, snapshot, update, save, onBack, onNext }: { task: Task; snapshot: Snapshot; update: SnapshotUpdate; save: () => Promise<Task>; onBack: () => void; onNext: () => void }) {
  const { refresh } = useApp();
  const [uploadBusy, setUploadBusy] = useState(false);
  const [error, setError] = useState("");
  const [instruction, setInstruction] = useState("");
  const [candidate, setCandidate] = useState<NarrationCandidate | null>(null);
  const voice = (task.files as ProjectFile[]).find(file => file.id === snapshot.voiceFileId);
  const narrationText = snapshot.narrationText || snapshot.manuscript.text;
  const transcriptJob = useProjectJob<TranscriptResult>(task.content_id, "project.transcript", async result => {
    if (!result.words?.length) throw new Error("转写完成但没有可用词语，请检查旁白内容");
    await refresh();
    update({ transcript: { words: result.words, status: "succeeded" }, transcriptStale: false, workflow_stage: 2 });
  }, Number(task.source?.yingxu?.revision || 0));
  const narrationJob = useProjectJob<NarrationCandidate>(task.content_id, "project.narration_candidate", result => setCandidate(result), Number(task.source?.yingxu?.revision || 0));
  const busy = uploadBusy || transcriptJob.busy || narrationJob.busy;

  async function upload(file: File) {
    setUploadBusy(true); setError("");
    try {
      const result = await uploadProjectFile(task, file, "audio");
      await refresh();
      update({ voiceFileId: result.id, voiceDuration: result.media_info.duration_seconds, rhythm: "旁白驱动", transcript: undefined, transcriptStale: false, ...resetProduction });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "旁白上传失败"); }
    finally { setUploadBusy(false); }
  }

  async function transcribe() {
    if (!voice) { setError("请先上传真人旁白"); return; }
    setError("");
    try {
      const saved = await save();
      await transcriptJob.startAndWait(`/api/tasks/${task.content_id}/transcript`, { file_id: voice.id, revision: saved.source?.yingxu?.revision || 0 });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "词级时间码生成失败"); }
  }

  async function suggestNarration() {
    if (!voice) { setError("请先上传真人旁白；AI 只生成修改稿，不会合成音频"); return; }
    setError("");
    try {
      const saved = await save();
      await narrationJob.startAndWait(`/api/tasks/${task.content_id}/yingxu-narration-candidate`, {
        revision: saved.source?.yingxu?.revision || 0,
        instruction,
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "AI 旁白修改稿生成失败"); }
  }

  function adoptCandidate() {
    if (!candidate || candidate.source_file_id !== snapshot.voiceFileId) { setError("当前旁白已更换，请重新生成修改稿"); return; }
    update({
      narrationText: candidate.candidate,
      narrationVersions: [...(snapshot.narrationVersions || []), {
        text: narrationText,
        voiceFileId: snapshot.voiceFileId,
        transcript: snapshot.transcript,
        created_at: new Date().toISOString(),
      }],
      transcriptStale: true,
      ...resetProduction,
    });
    setCandidate(null);
  }

  const ready = Boolean(snapshot.transcript?.words?.length) && !snapshot.transcriptStale;
  return <Card>
    <div className="card-head"><div><h2>确定旁白与全片时长 <Help title="声音决定时间"><p>上传录音：以定稿文案为准。</p><p>AI 协助修改：只生成候选文本，不替换当前音频。</p><p>词级时间码：分镜切分和字幕同步的依据。</p></Help></h2><p className="sub">上传并确认真人旁白；生成词级时间码，为后续分镜切分和字幕同步提供依据。</p></div><Badge>{ready ? "已生成" : "待生成"}</Badge></div>
    <UploadPanel label="上传真人旁白" accept="audio/*" disabled={busy} onFile={file => void upload(file)} />
    {voice && <><MediaSummary file={voice} /><audio controls src={voice.url} aria-label="当前旁白" /></>}
    <div className="video-project-field"><label className="video-project-field-label" htmlFor="narration-text">当前旁白修改稿</label><textarea id="narration-text" className="textarea" value={narrationText} onChange={event => update({ narrationText: event.target.value, transcriptStale: true, ...resetProduction })} /><p className="sub">当前音频和原始文本保留；修改文本后需要重新录制或上传对应音频，再生成时间码。</p></div>
    <div className="video-project-field"><label className="video-project-field-label" htmlFor="narration-instruction">AI 修改要求 <span className="quiet">可选</span></label><input id="narration-instruction" className="input" value={instruction} onChange={event => setInstruction(event.target.value)} placeholder="例如：清理重复口头语，保留所有数字与品牌名" /><div className="video-project-actions"><Button disabled={busy || !voice} onClick={() => void suggestNarration()}>{narrationJob.busy ? "后台生成修改稿…" : "✦ AI 生成旁白修改稿"}</Button><Button variant="primary" disabled={busy || !voice} onClick={() => void transcribe()}>{transcriptJob.busy ? "后台转写中…" : "生成词级时间码（必需）"}</Button></div></div>
    <ProjectJobStatus job={narrationJob.job} label="AI 旁白修改稿" error={narrationJob.error} />
    <ProjectJobStatus job={transcriptJob.job} label="词级时间码" error={transcriptJob.error} />
    {candidate && <div className="video-project-candidate"><strong>AI 旁白修改候选 · 尚未采用</strong><p className="sub">来自当前音频 #{candidate.source_file_id} 的文本；未生成新音频，当前音频与文本均未覆盖。</p><textarea className="textarea" aria-label="AI 旁白修改候选" value={candidate.candidate} onChange={event => setCandidate({ ...candidate, candidate: event.target.value })} /><div className="video-project-actions"><Button variant="primary" onClick={adoptCandidate}>采用修改稿，保留当前音频</Button><Button onClick={() => setCandidate(null)}>保留当前修改稿</Button></div></div>}
    {(snapshot.narrationVersions?.length || 0) > 0 && <details><summary>历史旁白文本与音频引用 · {snapshot.narrationVersions.length} 版</summary>{snapshot.narrationVersions.map((version: any, index: number) => <div className="video-project-original" key={`${version.created_at}-${index}`}><strong>历史 #{index + 1} · 音频 #{version.voiceFileId || "未关联"}</strong><p>{version.text}</p><small>历史词级时间码 {version.transcript?.words?.length || 0} 条；文件未删除。</small></div>)}</details>}
    {snapshot.transcriptStale && <p className="video-project-note">当前时间码对应旧文本和旧录音，必须上传对应新录音并重新生成。</p>}
    {snapshot.transcript?.words?.length ? <div className="video-project-original"><strong>词级时间码 · 真实转写</strong><p className="sub">用于分镜切分与字幕同步；当前共 {snapshot.transcript.words.length} 个词/片段。</p>{snapshot.transcript.words.map((word, index) => <div className="video-project-actions" key={`${word.text}-${index}`}><input className="input" aria-label={`词语 ${index + 1}`} value={word.text} readOnly /><input className="input" aria-label={`开始 ${index + 1}`} type="number" value={word.start} readOnly /><input className="input" aria-label={`结束 ${index + 1}`} type="number" value={word.end} readOnly /></div>)}</div> : <p className="quiet">未成功生成当前旁白版本的词级时间码不可继续。</p>}
    <div className="video-project-timing"><strong>{voice?.media_info.duration_seconds?.toFixed(2) || "待确认"}</strong><span>秒 · 全片总时长<br />最终旁白确定后显示</span></div>
    {error && <p className="video-project-error" role="alert">{error}</p>}
    <div className="video-project-actions"><Button onClick={onBack}>← 上一步</Button><Button variant="primary" disabled={!ready || busy} onClick={onNext}>确认旁白与时长 →</Button></div>
  </Card>;
}

type DirectorCandidate = { shots: ProjectShot[]; style_summary?: string; timing_note?: string; alignment?: string; [key: string]: any };

export function StoryboardStage({ task, snapshot, update, save, onBack, onNext }: { task: Task; snapshot: Snapshot; update: SnapshotUpdate; save: (override?: ProjectSnapshot) => Promise<Task>; onBack: () => void; onNext: () => void }) {
  const { refresh } = useApp();
  const [selected, setSelected] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [activeShots, setActiveShots] = useState<Set<number>>(new Set());
  const [batchTotal, setBatchTotal] = useState(0);
  const [candidate, setCandidate] = useState<DirectorCandidate | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const files = task.files as ProjectFile[];
  const shot = selected === null ? null : snapshot.shots[selected];
  const directorJob = useProjectJob<{ candidate: DirectorCandidate }>(task.content_id, "project.director_candidate", result => setCandidate(result.candidate), Number(task.source?.yingxu?.revision || 0));
  const shotJob = useProjectJob<ProjectFile>(task.content_id, "project.ai_video", (result, completedJob) => {
    const index = completedJob.input.payload?.shot_index;
    if (typeof index !== "number") return;
    update(previous => ({
      ...previous,
      shots: previous.shots.map((item, position) => position === index ? {
        ...item,
        fileId: result.id,
        source: "ai_video",
        confirmed: false,
        needsRegeneration: false,
        aiCandidateFileIds: [...new Set([...(item.aiCandidateFileIds || []), result.id])],
      } : item),
      ...resetProduction,
    }));
    void refresh();
  }, Number(task.source?.yingxu?.revision || 0));
  const operationBusy = busy || directorJob.busy || shotJob.busy;

  function shotId() {
    return globalThis.crypto?.randomUUID?.() || `shot-${Date.now()}`;
  }

  async function plan() {
    setBusy(true); setError("");
    try {
      const saved = await save();
      await directorJob.startAndWait(`/api/tasks/${task.content_id}/yingxu-director-candidate`, { revision: saved.source?.yingxu?.revision || 0 });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "编导方案生成失败"); }
    finally { setBusy(false); }
  }

  function adoptCandidate() {
    if (!candidate) return;
    update({
      shots: candidate.shots.map(item => ({ ...item, id: item.id || shotId(), confirmed: false, needsRegeneration: !item.fileId })),
      directorPlan: candidate,
      storyboardHistory: snapshot.shots.length ? [...(snapshot.storyboardHistory || []), snapshot.shots] : snapshot.storyboardHistory,
      ...resetProduction,
    });
    setCandidate(null);
    setChecked(new Set());
  }

  function patchShot(index: number, patch: Partial<ProjectShot>) {
    update({ shots: snapshot.shots.map((item, position) => position === index ? { ...item, confirmed: false, needsRegeneration: true, timing_source: "manual", ...patch } : item), ...resetProduction });
  }

  function replaceShots(shots: ProjectShot[]) {
    update({ shots, ...resetProduction });
    setChecked(new Set());
  }

  function addShot() {
    const start = snapshot.shots.at(-1)?.end_seconds ?? snapshot.shots.reduce((total, item) => total + Number(item.duration || 0), 0);
    replaceShots([...snapshot.shots, { id: shotId(), title: `镜头 ${snapshot.shots.length + 1}`, text: "", desc: "请描述本镜画面", motion: "请描述元素动作与转场", duration: 2, start_seconds: start, end_seconds: start + 2, source: "Remotion 代码", timing_source: "manual", confirmed: false, needsRegeneration: true }]);
  }

  function removeShot(index: number) {
    replaceShots(snapshot.shots.filter((_, position) => position !== index));
    setSelected(null);
  }

  function moveShot(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= snapshot.shots.length) return;
    const shots = [...snapshot.shots];
    [shots[index], shots[target]] = [shots[target], shots[index]];
    replaceShots(shots);
    setSelected(target);
  }

  function splitShot(index: number) {
    const item = snapshot.shots[index];
    if (item.text.trim().length < 2) { setError("请先填写至少两个字的旁白，再拆分本镜"); return; }
    const cut = Math.ceil(item.text.length / 2);
    const start = Number(item.start_seconds || 0);
    const middle = start + Number(item.duration) / 2;
    const end = Number(item.end_seconds ?? start + Number(item.duration));
    const base = { ...item, fileId: undefined, aiCandidateFileIds: [], confirmed: false, needsRegeneration: true, timing_source: "manual", source: "Remotion 代码" };
    replaceShots([...snapshot.shots.slice(0, index), { ...base, id: shotId(), text: item.text.slice(0, cut), duration: middle - start, end_seconds: middle }, { ...base, id: shotId(), text: item.text.slice(cut), start_seconds: middle, end_seconds: end, duration: end - middle }, ...snapshot.shots.slice(index + 1)]);
    setSelected(null);
  }

  function mergeShot(index: number) {
    const next = snapshot.shots[index + 1];
    if (!next) return;
    const item = snapshot.shots[index];
    const merged = { ...item, text: `${item.text}${next.text}`, title: item.title || next.title, desc: `${item.desc}\n${next.desc}`.trim(), duration: Number(item.duration) + Number(next.duration), end_seconds: next.end_seconds, fileId: undefined, aiCandidateFileIds: [], confirmed: false, needsRegeneration: true, timing_source: "manual", source: "Remotion 代码" };
    replaceShots([...snapshot.shots.slice(0, index), merged, ...snapshot.shots.slice(index + 2)]);
    setSelected(null);
  }

  async function uploadShot(index: number, file: File) {
    setError("");
    try {
      const result = await uploadProjectFile(task, file, "video");
      await refresh();
      patchShot(index, { fileId: result.id, duration: result.media_info.duration_seconds, source: "user_upload", needsRegeneration: false });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "画面文件上传失败"); }
  }

  async function generateShot(index: number, base: ProjectSnapshot) {
    const nextSnapshot = { ...base, shots: base.shots.map((item, position) => position === index ? { ...item, fileId: undefined, source: "Remotion 代码", confirmed: false, needsRegeneration: true } : item) };
    const saved = await save(nextSnapshot);
    const result = await shotJob.startAndWait(`/api/tasks/${task.content_id}/ai-video`, {
      revision: saved.source?.yingxu?.revision || 0, shot_index: index,
    });
    const completed = { ...nextSnapshot, shots: nextSnapshot.shots.map((item, position) => position === index ? { ...item, fileId: result.id, source: "ai_video", confirmed: false, needsRegeneration: false, aiCandidateFileIds: [...new Set([...(item.aiCandidateFileIds || []), result.id])] } : item) };
    update({ shots: completed.shots, ...resetProduction });
    return completed;
  }

  async function generateSelected(index?: number, all = false) {
    const indexes = index === undefined ? all ? snapshot.shots.map((_, position) => position).filter(position => !snapshot.shots[position].fileId || snapshot.shots[position].needsRegeneration) : [...checked].sort((a, b) => a - b) : [index];
    if (!indexes.length) { setError(all ? "所有镜头都已有当前画面，无需重复生成" : "请先选择要生成的分镜"); return; }
    setBusy(true); setError(""); setActiveShots(new Set(indexes)); setBatchTotal(indexes.length);
    try {
      let working = snapshot;
      for (const current of indexes) {
        working = await generateShot(current, working);
        setActiveShots(previous => { const next = new Set(previous); next.delete(current); return next; });
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "AI 单镜生成失败"); }
    finally { setBusy(false); setActiveShots(new Set()); setBatchTotal(0); }
  }

  const allConfirmed = snapshot.shots.length > 0 && snapshot.shots.every(item => item.confirmed && item.fileId);
  const sampleApprovedForRender = sampleApproved(snapshot);
  return <>
    <StyleLibrary task={task} snapshot={snapshot} update={update} onStyleChange={() => setCandidate(null)} />
    <Card>
      <div className="card-head"><div><h2>2 · 分镜方案 <Help title="分镜与代码"><p>AI 先规划每镜旁白、画面和动作；采用候选后才会替换当前分镜。</p><p>确认分镜后，Kimi 编写 Remotion TSX 代码，本地校验并渲染真实 MP4。</p></Help></h2><p className="sub">AI 生成候选，或手工新增；每镜都可以修改、拆分、合并和锁定。</p></div><Badge>{snapshot.shots.length} 镜</Badge></div>
      <div className="video-project-actions"><Button variant="primary" disabled={operationBusy || !snapshot.style || !snapshot.transcript?.words?.length || snapshot.transcriptStale} onClick={() => void plan()}>{directorJob.busy ? "后台生成候选…" : "AI 生成分镜方案"}</Button><Button disabled={operationBusy} onClick={addShot}>＋ 手工新增分镜</Button></div>
      <ProjectJobStatus job={directorJob.job} label="AI 分镜方案" error={directorJob.error} />
      {(!snapshot.style || !snapshot.transcript?.words?.length || snapshot.transcriptStale) && <p className="video-project-note">AI 分镜需要先选择画风，并具有当前文案与旁白对应的有效词级时间码；手工新增始终可用。</p>}
      {candidate && <div className="video-project-candidate"><div className="card-head"><div><h3>候选分镜方案 · 尚未采用</h3><p className="sub">{candidate.style_summary || "请逐镜检查候选内容"}</p></div><Badge tone="orange">当前分镜未改变</Badge></div><p className="sub">{candidate.alignment === "word_transcript" ? "起止时间来自真实词级时间码，停顿计入相邻镜头。" : candidate.alignment === "word_transcript_approximate" ? `识别与正式文案相似度 ${((candidate.transcript_similarity || 0) * 100).toFixed(1)}%；已近似对齐${candidate.estimated_missing_shot_indexes?.length ? `，${candidate.estimated_missing_shot_indexes.length} 镜缺少完整词语证据` : ""}，采用前请逐镜检查。` : candidate.alignment === "estimated_transcript_mismatch" ? `转写与正式文案存在差异（相似度 ${((candidate.transcript_similarity || 0) * 100).toFixed(1)}%）；本候选按文案估算时长，未声称真实词级对齐，采用后请逐镜检查。` : "旧项目兼容：当前没有可用的逐词对齐，采用后请逐镜检查时间。"}</p><div className="video-project-candidate-list">{candidate.shots.map((item, index) => <section key={item.id || index}><strong>{index + 1}. {item.title || `镜头 ${index + 1}`}</strong><p>{item.start_seconds ?? 0}–{item.end_seconds ?? item.duration} 秒 · {item.text}</p><p>{item.desc}</p><small>{item.motion || "动作待补充"}</small></section>)}</div><div className="video-project-actions"><Button variant="primary" onClick={adoptCandidate}>采用这套分镜</Button><Button onClick={() => setCandidate(null)}>保留当前分镜</Button></div></div>}
      {snapshot.shots.length ? <div className="video-project-shot-grid">{snapshot.shots.map((item, index) => <article className="video-project-shot" key={item.id || index}><div className="video-project-shot-head"><label className="video-project-shot-check"><input type="checkbox" checked={checked.has(index)} onChange={event => { const next = new Set(checked); if (event.target.checked) next.add(index); else next.delete(index); setChecked(next); }} />选择用于批量生成</label><Badge tone={item.confirmed ? "green" : "orange"}>{activeShots.has(index) ? "生成中" : item.confirmed ? "已确认" : item.needsRegeneration ? "待重新生成" : item.fileId ? "待确认画面" : "待写代码并渲染"}</Badge></div>{item.keyframe_file_id && <img src={`/api/files/${item.keyframe_file_id}/media`} alt={`镜头 ${index + 1} 关键帧`} />}<strong>{item.title || `镜头 ${index + 1}`}</strong><small>{item.start_seconds ?? 0}–{item.end_seconds ?? item.duration} 秒 · {item.timing_source === "word_transcript" ? "真实词级时间码" : "手工／旧方案时间"}</small><small>{item.text || "无旁白"}</small><small>{item.desc || item.visual_observation || "画面描述待补充"}</small><div className="video-project-actions"><Button size="small" onClick={() => setSelected(index)}>逐镜编辑</Button><Button size="small" disabled={operationBusy} onClick={() => setPendingDelete(index)}>删除分镜</Button></div></article>)}</div> : <Empty title="还没有分镜" description="使用 AI 生成候选，或直接手工新增第一镜；不必返回旧编辑器。" action={<Button onClick={addShot}>＋ 手工新增分镜</Button>} />}
      {error && <p className="video-project-error" role="alert">{error}</p>}
    </Card>
    <Card>
      <div className="card-head"><div><h2>3 · 批量生成选中单镜</h2><p className="sub">先勾选分镜，再批量调用 Kimi 编写 TSX、校验并由 Remotion 渲染。只制作一个镜头时，请使用“逐镜编辑”里的生成按钮。</p></div><Badge>真实代码与文件</Badge></div>
      <div className="video-project-actions"><Button disabled={operationBusy || checked.size === 0} onClick={() => void generateSelected()}>AI 生成选中的 {checked.size} 镜</Button><Button disabled={operationBusy || !snapshot.shots.length} onClick={() => void generateSelected(undefined, true)}>AI 生成全部待制作镜头</Button></div>
      <ProjectJobStatus job={shotJob.job} label="Remotion 单镜" error={shotJob.error} completed={batchTotal ? batchTotal - activeShots.size : undefined} total={batchTotal || undefined} />
      <SampleStage task={task} snapshot={snapshot} update={update} save={save} continuousOnly requireConfirmed />
      <div className="video-project-actions"><Button onClick={onBack}>← 上一步</Button><Button variant="primary" disabled={!allConfirmed || !sampleApprovedForRender} onClick={onNext}>进入合成验收 →</Button></div>
    </Card>
    {shot && selected !== null && <Modal open onOpenChange={() => setSelected(null)} title={`镜头 ${selected + 1} · 详情`} description="修改只影响本镜；旧代码、上传文件和 AI 画面版本均保留。" wide>
      <div className="video-project-field"><label className="video-project-field-label" htmlFor="shot-title">屏幕标题</label><input id="shot-title" className="input" value={shot.title} onChange={event => patchShot(selected, { title: event.target.value })} /></div>
      <div className="video-project-field"><label className="video-project-field-label" htmlFor="shot-time">起止时间（秒）</label><div className="video-project-actions"><input id="shot-time" className="input" aria-label="镜头开始时间" type="number" min="0" value={shot.start_seconds ?? 0} onChange={event => patchShot(selected, { start_seconds: Number(event.target.value), duration: Number(shot.end_seconds ?? shot.duration) - Number(event.target.value) })} /><input className="input" aria-label="镜头结束时间" type="number" min="0.1" value={shot.end_seconds ?? shot.duration} onChange={event => patchShot(selected, { end_seconds: Number(event.target.value), duration: Number(event.target.value) - Number(shot.start_seconds ?? 0) })} /></div><p className="sub">手工调整后标记为人工时间；不会声称仍由词级时间码自动对齐。</p></div>
      <div className="video-project-field"><label className="video-project-field-label" htmlFor="shot-text">旁白文字</label><textarea id="shot-text" className="textarea" value={shot.text} onChange={event => patchShot(selected, { text: event.target.value })} /></div>
      <div className="video-project-field"><label className="video-project-field-label" htmlFor="shot-description">画面描述</label><textarea id="shot-description" className="textarea" value={shot.desc} onChange={event => patchShot(selected, { desc: event.target.value })} /></div>
      <div className="video-project-field"><label className="video-project-field-label" htmlFor="shot-motion">动作与转场</label><textarea id="shot-motion" className="textarea" value={shot.motion || ""} onChange={event => patchShot(selected, { motion: event.target.value })} /></div>
      <div className="video-project-field"><label className="video-project-field-label" htmlFor="shot-reference">视觉参考建议</label><textarea id="shot-reference" className="textarea" value={shot.visual_reference || ""} onChange={event => patchShot(selected, { visual_reference: event.target.value })} placeholder="描述参考构图、材质和运动…" /></div>
      <label><input type="checkbox" checked={Boolean(shot.locked)} onChange={event => patchShot(selected, { locked: event.target.checked })} />锁定本镜，AI 重新规划时保留素材</label>
      <div className="video-project-original"><strong>当前真实画面</strong>{shot.fileId ? <video controls src={files.find(file => file.id === shot.fileId)?.url} aria-label="当前镜头画面" /> : <p className="quiet">尚未生成或上传本镜画面</p>}<MediaSummary file={files.find(file => file.id === shot.fileId)} /><UploadButton label="上传 / 更换视频" accept="video/*" onFile={file => void uploadShot(selected, file)} /></div>
      <div className="video-project-original"><strong>Kimi + Remotion</strong><p className="sub">根据本镜描述和整片画风写代码，输出无声单镜 MP4；不会覆盖已有候选。</p><Button disabled={operationBusy} onClick={() => void generateSelected(selected)}>{activeShots.has(selected) ? "正在写代码并渲染…" : "AI 写代码并生成新版本"}</Button>{(shot.aiCandidateFileIds?.length || 0) > 0 && <label className="video-project-field">AI 生成版本<select className="input" aria-label="AI 生成版本" value={shot.source === "ai_video" ? shot.fileId : ""} onChange={event => { const id = Number(event.target.value); update({ shots: snapshot.shots.map((item, position) => position === selected ? { ...item, fileId: id, source: "ai_video", confirmed: false, needsRegeneration: false } : item), ...resetProduction }); }}><option value="">选择 AI 版本</option>{shot.aiCandidateFileIds?.map(id => { const file = files.find(item => item.id === id); return file ? <option key={id} value={id}>{file.original_name} · #{id}</option> : null; })}</select></label>}</div>
      <div className="video-project-actions"><Button disabled={selected === 0} onClick={() => moveShot(selected, -1)}>上移</Button><Button disabled={selected === snapshot.shots.length - 1} onClick={() => moveShot(selected, 1)}>下移</Button><Button onClick={() => splitShot(selected)}>拆分本镜</Button><Button disabled={selected === snapshot.shots.length - 1} onClick={() => mergeShot(selected)}>与下一镜合并</Button></div>
      <div className="video-project-dialog-actions"><Button onClick={() => setSelected(null)}>保存本镜</Button><Button variant="primary" disabled={!shot.fileId} onClick={() => { update({ shots: snapshot.shots.map((item, position) => position === selected ? { ...item, confirmed: true } : item), ...resetProduction }); setSelected(null); }}>确认本镜真实画面</Button></div>
    </Modal>}
    {pendingDelete !== null && <Modal open onOpenChange={() => setPendingDelete(null)} title={`删除镜头 ${pendingDelete + 1}？`} description="仅移除分镜，已有素材和生成文件保留">
      <p>删除后需要重新检查连续样片和完整成片。历史制作版本及项目文件不会删除。</p>
      <div className="video-project-dialog-actions"><Button onClick={() => setPendingDelete(null)}>取消</Button><Button variant="primary" onClick={() => { removeShot(pendingDelete); setPendingDelete(null); }}>确认删除分镜</Button></div>
    </Modal>}
  </>;
}

export default function OriginalProject() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { task, loading } = useProjectTask(id);
  if (!id) return <div className="video-project-workspace"><PageHeader eyebrow="ORIGINAL STUDIO" title="原创" description="从你的文案和叙事方向出发，让声音、音乐与画面逐步成形。" actions={<Badge>你的表达，由你决定</Badge>} /><StageNavigation mode="original" current={0} locked onChange={() => undefined} /><CreateOriginal onCreated={created => navigate(`/projects/original/${created.content_id}`)} /></div>;
  if (loading) return <Empty title="正在读取视频项目" description="正在从原任务恢复内容，请稍候。" />;
  if (!task) return <Empty title="未找到这个视频项目" description="项目可能属于另一个工作区，或链接已经失效。" action={<Link className="button" to="/projects">返回视频项目</Link>} />;
  return <OriginalWorkspace key={task.content_id} task={task} />;
}

function OriginalWorkspace({ task }: { task: Task }) {
  const { snapshot, update, save, saving, message } = useVideoProject(task);
  const stage = snapshot.workflow_stage ?? 0;
  return <div className="video-project-workspace">
    <PageHeader eyebrow="ORIGINAL STUDIO" title="原创" description="从你的文案和叙事方向出发，让声音、音乐与画面逐步成形。" actions={<div className="actions"><Badge>你的表达，由你决定</Badge><Link className="button" to="/projects">我的项目</Link><Link className="button" to={`/tasks/${task.content_id}/editor`}>原编辑器</Link></div>} />
    <StageNavigation mode="original" current={stage} onChange={next => update({ workflow_stage: next })} />
    {stage === 0 && <ManuscriptStage task={task} snapshot={snapshot} update={update} save={save} onNext={() => update({ workflow_stage: 1 })} />}
    {stage === 1 && <NarrationStage task={task} snapshot={snapshot} update={update} save={save} onBack={() => update({ workflow_stage: 0 })} onNext={() => update({ workflow_stage: 2 })} />}
    {stage === 2 && <MusicStage task={task} snapshot={snapshot} update={update} save={save} onBack={() => update({ workflow_stage: 1 })} onNext={() => update({ workflow_stage: 3 })} />}
    {stage === 3 && <StoryboardStage task={task} snapshot={snapshot} update={update} save={save} onBack={() => update({ workflow_stage: 2 })} onNext={() => update({ workflow_stage: 4 })} />}
    {stage === 4 && <FinalStage task={task} snapshot={snapshot} update={update} save={save} requireSample onBack={() => update({ workflow_stage: 3 })} />}
    {saving && <p className="quiet">正在保存到原任务…</p>}{message && <p className="video-project-note" role="status">{message}</p>}
  </div>;
}
