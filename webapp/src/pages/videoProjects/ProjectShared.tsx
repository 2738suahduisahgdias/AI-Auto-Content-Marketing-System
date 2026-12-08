import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api, jsonOptions } from "../../lib/api";
import { useApp } from "../../AppContext";
import { Badge, Button, Card, Modal, Progress } from "../../components/ui";
import type { Task } from "../../lib/types";
import { effectiveShotDuration, fileAudioPresent, fileDuration, projectJobActive, projectJobProgress, sampleApproved, stageNames, useProjectJob, type ProjectFile, type ProjectJob, type ProjectShot, type ProjectSnapshot, type ProjectType } from "./useVideoProject";

type SnapshotUpdate = (patch: Partial<ProjectSnapshot> | ((value: ProjectSnapshot) => ProjectSnapshot)) => void;

export function StageNavigation({ mode, current, onChange, locked = false }: { mode: ProjectType; current: number; onChange: (stage: number) => void; locked?: boolean }) {
  return <nav className="card video-project-stage-nav" aria-label="视频项目阶段">{stageNames[mode].map((name, index) => <span key={name} style={{ display: "contents" }}>{index > 0 && <i className="video-project-stage-line" />}<button type="button" aria-label={`查看${name}页面`} disabled={locked && index > current} className={`video-project-stage-button ${index === current ? "active" : index < current ? "done" : ""}`} onClick={() => onChange(index)}><strong>{index < current ? "✓" : String(index + 1).padStart(2, "0")}</strong>{name}</button></span>)}</nav>;
}

export function Help({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <span className="video-project-help"><Button size="small" variant="ghost" aria-label={`查看${title}提示`} aria-expanded={open} onClick={() => setOpen(value => !value)}>?</Button>{open && <div className="video-project-help-content"><strong>{title}</strong>{children}</div>}</span>;
}

export function UploadButton({ label, accept, onFile, disabled = false }: { label: string; accept: string; onFile: (file: File) => void; disabled?: boolean }) {
  const id = useId();
  return <label className="button" htmlFor={id} aria-disabled={disabled}>{label}<input id={id} type="file" accept={accept} hidden disabled={disabled} onChange={event => {
    const file = event.target.files?.[0];
    if (file) onFile(file);
    event.target.value = "";
  }} /></label>;
}

export function UploadPanel({ label, accept, onFile, disabled = false }: { label: string; accept: string; onFile: (file: File) => void; disabled?: boolean }) {
  const id = useId();
  const [fileName, setFileName] = useState("");
  return <div className="empty video-project-upload"><div className="video-project-upload-icon">↥</div><strong>{label}</strong><p>选择文件后可在此查看文件名</p><label className="button" htmlFor={id} aria-disabled={disabled}>选择文件<input id={id} type="file" accept={accept} hidden disabled={disabled} onChange={event => {
    const file = event.target.files?.[0];
    if (file) { setFileName(file.name); onFile(file); }
    event.target.value = "";
  }} /></label><p>{fileName || "尚未选择文件"}</p></div>;
}

export async function uploadProjectFile(task: Task, file: File, kind: string): Promise<ProjectFile> {
  return api<ProjectFile>(`/api/tasks/${task.content_id}/yingxu-files?kind=${encodeURIComponent(kind)}&filename=${encodeURIComponent(file.name)}`, {
    method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file,
  });
}

export function MediaSummary({ file }: { file?: ProjectFile }) {
  if (!file) return <p className="quiet">尚未选择文件</p>;
  const duration = fileDuration(file);
  return <div className="video-project-note"><strong>{file.original_name}</strong><p>{duration === undefined ? "时长待读取" : `时长 ${duration.toFixed(2)} 秒`} · {fileAudioPresent(file) ? "检测到音轨，人声、音乐和音效需人工确认" : "未检测到音轨"}</p></div>;
}

const projectStageNames: Record<string, string> = {
  queued: "等待后台执行",
  leased: "后台任务已领取",
  running: "后台执行中",
  retry_wait: "等待重试",
  model_loading: "加载模型",
  model_ready: "模型已就绪",
  transcribing: "转写中",
  writing: "写出字幕",
  succeeded: "已完成",
  failed: "执行失败",
  cancelled: "已取消",
};

export function ProjectJobStatus({ job, label, completed, total, error = "" }: { job?: ProjectJob | null; label: string; completed?: number; total?: number; error?: string }) {
  if (!job && !error) return null;
  const countable = completed !== undefined && total !== undefined && total > 0;
  const value = countable ? completed / total : projectJobProgress(job);
  const showPercent = job?.status === "succeeded" || job?.kind === "project.transcript" || countable || /\d+\/\d+/.test(job?.stage || "");
  return <div className="video-project-note" aria-live="polite" data-project-job={job?.id}>
    <Progress value={value} />
    {job && <p className="sub">{label} · {projectStageNames[job.stage] || job.stage || projectStageNames[job.status] || job.status}{showPercent ? ` · ${Math.round(value * 100)}%` : " · 不估算百分比"}{projectJobActive(job) ? " · 离开本页后仍可从原项目恢复" : ""}</p>}
    {(error || job?.error?.message) && <p className="video-project-error">{error || job?.error?.message}</p>}
  </div>;
}

export function MusicStage({ task, snapshot, update, save, onBack, onNext, benchmark = false }: {
  task: Task;
  snapshot: ProjectSnapshot;
  update: SnapshotUpdate;
  save: () => Promise<Task>;
  onBack: () => void;
  onNext: () => void;
  benchmark?: boolean;
}) {
  const { refresh } = useApp();
  const folderId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [separationStatus, setSeparationStatus] = useState("");
  const [mixing, setMixing] = useState(false);
  const [folderStatus, setFolderStatus] = useState("首次使用：请先选择音乐库文件夹");
  const voiceRef = useRef<HTMLAudioElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const files = task.files as ProjectFile[];
  const voice = files.find(file => file.id === snapshot.voiceFileId);
  const music = files.find(file => file.id === snapshot.bgmFileId);
  const adapted = files.find(file => file.id === snapshot.musicAdaptedFileId);
  const musicConfirmed = Boolean(snapshot.musicConfirmed);
  const targetDuration = benchmark ? snapshot.shots.reduce((total, shot) => total + (effectiveShotDuration(shot, files) || 0), 0) : fileDuration(voice);
  const replacementReady = snapshot.shots.every(shot => {
    const file = files.find(item => item.id === shot.fileId);
    return !fileAudioPresent(file) || shot.audio_source !== "original";
  });
  const conflictResolved = !benchmark || (snapshot.musicConflict === "replace" ? replacementReady : Boolean(snapshot.musicConflictResolved));
  const confirmationReady = benchmark
    ? conflictResolved && (snapshot.musicConflict === "original" || Boolean(adapted))
    : Boolean(adapted);
  const audioFiles = files.filter(file => file.kind === "audio" && file.id !== snapshot.voiceFileId && !snapshot.shots.some(shot => shot.narrationFileId === file.id));
  const generateJob = useProjectJob<Task>(task.content_id, "project.music_generate", async result => {
    const generated = [...result.files].reverse().find(file => file.media_info.provider === "kimi_cli" && file.media_info.renderer === "local_score_synth");
    if (!generated) throw new Error("后台任务未返回 Kimi 配乐文件");
    await refresh();
    update({ bgmFileId: generated.id, musicAdaptedFileId: undefined, musicConfirmed: false, finalApprovedFileId: undefined });
  }, Number(task.source?.yingxu?.revision || 0));
  const adaptJob = useProjectJob<Task>(task.content_id, "project.music_adapt", async (result, completedJob) => {
    const sourceId = completedJob.input.payload?.file_id;
    const adaptedFile = (result.files as ProjectFile[]).find(file => file.media_info.adapted_from === sourceId);
    if (!adaptedFile) throw new Error("后台任务未返回可识别的音乐适配版本");
    await refresh();
    update({ bgmFileId: adaptedFile.id, musicAdaptedFileId: adaptedFile.id, musicConfirmed: false, finalApprovedFileId: undefined });
  }, Number(task.source?.yingxu?.revision || 0));
  const separateJob = useProjectJob<Task>(task.content_id, "project.audio_separate", async () => {
    await refresh();
    setSeparationStatus("已生成独立人声和伴奏文件；原音频未修改，请在音乐库中试听选择。");
  });
  const operationBusy = busy || generateJob.busy || adaptJob.busy || separateJob.busy;

  async function uploadMusic(file: File) {
    setBusy(true); setError("");
    try {
      const result = await uploadProjectFile(task, file, "audio");
      await refresh();
      update({ bgmFileId: result.id, musicAdaptedFileId: undefined, musicConfirmed: false, finalApprovedFileId: undefined });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "音乐上传失败"); }
    finally { setBusy(false); }
  }

  async function generateMusic() {
    if (!targetDuration) { setError("请先确认视频时长"); return; }
    setBusy(true); setError("");
    try {
      const saved = await save();
      await generateJob.startAndWait(`/api/tasks/${task.content_id}/music-generate`, {
        revision: saved.source?.yingxu?.revision || 0,
        duration_seconds: targetDuration, direction: snapshot.musicDirection || "克制、清晰、轻柔，不遮挡旁白",
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Kimi 配乐生成失败"); }
    finally { setBusy(false); }
  }

  async function separateMusic() {
    if (!music) { setError("请先选择要分离的音频"); return; }
    setBusy(true); setError(""); setSeparationStatus("");
    try {
      await separateJob.startAndWait(`/api/tasks/${task.content_id}/audio-separate`, { file_id: music.id });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "声音分离失败"); }
    finally { setBusy(false); }
  }

  async function importFolder(fileList: FileList | null) {
    if (!fileList?.length) return;
    const audio = Array.from(fileList).filter(file => file.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name));
    setFolderStatus(`正在导入 ${audio.length} 首音乐…`);
    setBusy(true); setError("");
    try {
      for (const file of audio) await uploadProjectFile(task, file, "audio");
      await refresh();
      const folder = (fileList[0] as File & { webkitRelativePath?: string }).webkitRelativePath?.split("/")[0] || "已选择文件夹";
      setFolderStatus(`当前文件夹：${folder} · 已导入 ${audio.length} 首`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "音乐库导入失败"); setFolderStatus("导入失败，请重试"); }
    finally { setBusy(false); }
  }

  async function adapt() {
    if (!music || !targetDuration) { setError(benchmark ? "请先完成逐镜时长处理并选择音乐" : "请先上传旁白并选择音乐"); return; }
    setBusy(true); setError("");
    try {
      const saved = await save();
      const requested = snapshot.musicAdaptMethod || "suggest";
      const method = requested === "suggest" ? (Number(fileDuration(music)) > targetDuration ? "trim_fade" : "loop") : requested;
      await adaptJob.startAndWait(`/api/tasks/${task.content_id}/music-adapt`, {
        revision: saved.source?.yingxu?.revision || 0,
        file_id: music.id, method, duration_seconds: targetDuration,
      });
      if (saved.content_id !== task.content_id) throw new Error("项目编号发生变化，请停止操作并检查");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "适配失败"); }
    finally { setBusy(false); }
  }

  function playMix() {
    if (!music || (!voice && !benchmark)) { setError("请先上传旁白并选择音乐"); return; }
    if (mixing) {
      voiceRef.current?.pause(); musicRef.current?.pause(); setMixing(false); return;
    }
    if (musicRef.current) musicRef.current.volume = 0.35;
    const players = [voiceRef.current?.play(), musicRef.current?.play()].filter(Boolean) as Promise<void>[];
    void Promise.all(players).catch(() => setError("无法试听，请检查音频格式"));
    setMixing(true);
  }

  return <div className="video-project-layout music-layout">
    <Card>
      <div className="card-head"><div><h2>{benchmark ? "单独替换背景音乐" : "确定音乐"} <Help title="音乐与旁白"><p>分别试听声音和音乐，确认时长与适配版本。原曲不会被覆盖。</p></Help></h2><p className="sub">{benchmark ? "按逐镜旁白的当前时间线选择音乐；画面时长确定后需重新检查适配。" : "根据已确认的旁白与全片时长，确定配乐。"}</p></div><Badge>真实音频</Badge></div>
      {benchmark && <div className="video-project-note"><strong>视频自带声音检查</strong><p>{snapshot.shots.some(shot => shot.audio_source === "original") ? "有镜头使用视频自带声音，可能包含音乐。请选择处理方式后继续。" : "当前没有标记使用自带声音的镜头；仍应检查实际音轨。"}</p><div className="video-project-actions">{[["original", "保留视频自带声音，不另加背景音乐"], ["replace", "使用新背景音乐，先处理原视频声音"], ["mix", "保留自带声音并叠加新音乐（由我试听确认）"]].map(([value, label]) => <label key={value}><input type="radio" name="music-conflict" checked={snapshot.musicConflict === value} onChange={() => update({ musicConflict: value as ProjectSnapshot["musicConflict"], musicConflictResolved: value !== "replace", musicConfirmed: false, finalApprovedFileId: undefined })} />{label}</label>)}</div><p>混合音轨不能默认只去除音乐；需要静音或可靠分离后由用户确认。</p>{snapshot.musicConflict === "replace" && !replacementReady && <p className="video-project-error">仍有镜头使用自带声音。请返回逐镜替换，将这些镜头改为替换旁白或静音。</p>}</div>}
      <div className="video-project-original"><strong>旁白与配乐对比</strong><div className="video-project-compare">
        <section><h3>{benchmark ? "当前时间线" : "旁白"} · {targetDuration ? `${targetDuration.toFixed(2)} 秒` : "待确认"}</h3>{voice ? <audio ref={voiceRef} controls src={voice.url} /> : <p className="quiet">{benchmark ? "逐镜声音在上一页逐镜试听" : "尚未上传旁白，返回上一步添加"}</p>}</section>
        <section><h3>当前配乐 · {music ? `${music.original_name} · ${fileDuration(music)?.toFixed(2) || "待获取"} 秒` : "尚未选择"}</h3>{music ? <audio ref={musicRef} controls src={music.url} /> : <p className="quiet">从音乐库选择或上传</p>}{adapted && <p className="sub">适配版本 #{adapted.id} · 原曲 #{adapted.media_info.adapted_from} 不变</p>}</section>
      </div><p>时长差异：{targetDuration && music ? `${(fileDuration(music)! - targetDuration).toFixed(2)} 秒` : "选择有时长的旁白与配乐后显示差异"}；不会静默裁切或变速。</p></div>
      {snapshot.musicConflict !== "original" && <>
        <div className="video-project-field"><label className="video-project-field-label" htmlFor="adapt-method">音乐时长适配</label><select id="adapt-method" className="input" value={snapshot.musicAdaptMethod || "suggest"} onChange={event => update({ musicAdaptMethod: event.target.value, musicAdaptedFileId: undefined, musicConfirmed: false })}><option value="suggest">AI 建议适配方式</option><option value="trim_fade">音乐较长：选择结束点并淡出</option><option value="loop">音乐较短：循环衔接</option><option value="keep_silence">音乐较短：保留无音乐段落</option><option disabled>音乐较短：补充音乐（未接入）</option></select><p className="sub">适配当前视频，音乐库原曲不变。</p><div className="video-project-actions"><Button disabled={operationBusy || !music || !targetDuration} onClick={() => void adapt()}>{adaptJob.busy ? "后台适配中…" : "✦ AI 适配时长"}</Button><Button disabled={!music || (!voice && !benchmark)} onClick={playMix}>{mixing ? "暂停试听" : "▶ 试听适配后配乐与旁白"}</Button><Button disabled={!confirmationReady || musicConfirmed} onClick={() => update({ musicConfirmed: true, finalApprovedFileId: undefined })}>确认适配效果</Button></div></div>
        <ProjectJobStatus job={adaptJob.job} label="音乐时长适配" error={adaptJob.error} />
        <UploadPanel label="上传音乐或一次导入音乐库" accept="audio/*" disabled={operationBusy} onFile={file => void uploadMusic(file)} />
        <div className="video-project-field"><label className="video-project-field-label" htmlFor="music-direction">音乐方向</label><input id="music-direction" className="input" value={snapshot.musicDirection || ""} onChange={event => update({ musicDirection: event.target.value })} placeholder="例如：克制的钢琴，情绪逐渐明朗" /></div>
        <div className="video-project-actions"><Button disabled={operationBusy || !targetDuration} onClick={() => void generateMusic()}>{generateJob.busy ? "后台生成配乐…" : "✦ AI 生成配乐（Kimi）"}</Button><Button disabled={operationBusy || !music} onClick={() => void separateMusic()}>{separateJob.busy ? "后台分离中…" : "分离当前音频人声 / 伴奏"}</Button><p className="sub">Kimi 创作原创音符谱，客户端本地合成为真实 WAV；不是外部音乐大模型。分离由 Kimi 规划、本地 Demucs 执行。</p>{separationStatus && <p className="sub" role="status">{separationStatus}</p>}</div>
        <ProjectJobStatus job={generateJob.job} label="Kimi 配乐" error={generateJob.error} />
        <ProjectJobStatus job={separateJob.job} label="人声与伴奏分离" error={separateJob.error} />
        {adapted && <div className="video-project-note">适配版本已生成，请试听后确认。更换曲目、镜头声音或时长会要求重新确认。</div>}
      </>}
      {benchmark && snapshot.musicConflict === "original" && <div className="video-project-actions"><Button disabled={!confirmationReady || musicConfirmed} onClick={() => update({ musicConfirmed: true, finalApprovedFileId: undefined })}>确认不另加音乐</Button></div>}
      {error && <p className="video-project-error" role="alert">{error}</p>}
      <div className="video-project-actions"><Button onClick={onBack}>← 上一步</Button><Button variant="primary" disabled={!musicConfirmed || !conflictResolved} onClick={onNext}>{benchmark ? "确认音乐，继续合成 →" : "确认音乐 →"}</Button></div>
    </Card>
    <Card>
      <div className="card-head"><div><h2>音乐库</h2><p className="sub">首次使用先设置本地音乐文件夹，再浏览和选择音乐。</p></div><Badge>真实曲库</Badge></div>
      <label className="button" htmlFor={folderId} aria-disabled={busy}>选择 / 更换本地文件夹<input id={folderId} type="file" accept="audio/*" multiple hidden disabled={busy} {...{ webkitdirectory: "" }} onChange={event => { void importFolder(event.target.files); event.target.value = ""; }} /></label>
      <p className="sub">{folderStatus}</p>
      <div className="video-project-note">{music ? `当前选择：${music.original_name}` : "尚未选择音乐"}</div>
      <div className="video-project-library">{audioFiles.map(file => <div className="video-project-track" key={file.id}><div><strong>{file.original_name}</strong><small>#{file.id} · {fileDuration(file)?.toFixed(2) || "待获取"} 秒 · {file.media_info.adapted_from ? "适配版本" : "原始文件"}</small></div><audio controls src={file.url} aria-label={`试听${file.original_name}`} /><Button size="small" variant={snapshot.bgmFileId === file.id ? "primary" : "default"} onClick={() => update({ bgmFileId: file.id, musicAdaptedFileId: file.media_info.adapted_from ? file.id : undefined, musicConfirmed: false, finalApprovedFileId: undefined })}>{snapshot.bgmFileId === file.id ? "已选择" : "选择"}</Button></div>)}</div>
      <p className="sub">文件夹中的音乐会真实复制到当前项目；Kimi 原创配乐也会保存到当前项目音乐库。</p>
    </Card>
  </div>;
}

export function SampleStage({ task, snapshot, update, save, continuousOnly = false, requireConfirmed = false }: { task: Task; snapshot: ProjectSnapshot; update: SnapshotUpdate; save: () => Promise<Task>; continuousOnly?: boolean; requireConfirmed?: boolean }) {
  const { refresh } = useApp();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const files = task.files as ProjectFile[];
  const sampleIds = snapshot.sampleFileIds?.length ? snapshot.sampleFileIds : snapshot.sampleFileId ? [snapshot.sampleFileId] : [];
  const approvedIds = snapshot.sampleApprovedFileIds || (snapshot.sampleApprovedFileId ? [snapshot.sampleApprovedFileId] : []);
  const samples = sampleIds.map(id => files.find(file => file.id === id)).filter((file): file is ProjectFile => Boolean(file));
  const approved = sampleApproved(snapshot);
  const allConfirmed = snapshot.shots.length > 0 && snapshot.shots.every(shot => shot.confirmed && shot.fileId);
  const [renderTotal, setRenderTotal] = useState(0);
  const [renderCompleted, setRenderCompleted] = useState(0);
  const renderJob = useProjectJob<ProjectFile>(task.content_id, "project.render_preview", async result => {
    await refresh();
    update(previous => ({
      ...previous,
      sampleFileIds: [...new Set([...(previous.sampleFileIds || []), result.id])],
      sampleFileId: result.id,
      sampleApprovedFileIds: [],
      sampleApprovedFileId: undefined,
      finalApprovedFileId: undefined,
    }));
  }, Number(task.source?.yingxu?.revision || 0));

  async function render() {
    setBusy(true); setError("");
    const indices = continuousOnly ? [undefined] : selected.size ? [...selected] : [undefined];
    setRenderTotal(indices.length); setRenderCompleted(0);
    try {
      const saved = await save();
      const generated: number[] = [];
      for (const index of indices) {
        const file = await renderJob.startAndWait(`/api/tasks/${task.content_id}/yingxu-render`, {
          revision: saved.source?.yingxu?.revision || 0, preview: true, shot_index: index,
        });
        generated.push(file.id); setRenderCompleted(generated.length);
      }
      update({ sampleFileIds: generated, sampleFileId: generated.at(-1), sampleApprovedFileIds: [], sampleApprovedFileId: undefined, finalApprovedFileId: undefined });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "样片生成失败"); }
    finally { setBusy(false); setRenderTotal(0); }
  }

  function approve(id: number) {
    const nextApproved = [...new Set([...approvedIds, id])];
    const nextSnapshot = { ...snapshot, sampleFileIds: sampleIds, sampleApprovedFileIds: nextApproved };
    update({ sampleApprovedFileIds: nextApproved, sampleApprovedFileId: sampleApproved(nextSnapshot) ? id : undefined, finalApprovedFileId: undefined });
  }

  return <div className="video-project-sample">
    <div className="card-head"><div><h3>{continuousOnly ? "4 · 连续样片验收" : "样片检查"}</h3><p className="sub">{continuousOnly ? "单镜画面已在上方确认；这里检查带旁白、字幕和音乐的开头连续片段，不超过 10 秒。" : "手动选镜或自动选取不超过 10 秒的片段。"}</p></div><Button disabled={busy || renderJob.busy || !snapshot.shots.length || (requireConfirmed && !allConfirmed)} onClick={() => void render()}>{renderJob.busy ? "后台真实渲染…" : continuousOnly ? "生成连续样片" : "生成样片"}</Button></div>
    <ProjectJobStatus job={renderJob.job} label="Remotion 样片" error={renderJob.error} completed={renderTotal ? renderCompleted : undefined} total={renderTotal || undefined} />
    {continuousOnly && requireConfirmed && !allConfirmed && <p className="quiet">请先确认每个镜头的真实画面，再检查连续样片。</p>}
    {!continuousOnly && <div className="video-project-actions">{snapshot.shots.map((shot, index) => <label key={shot.id || index}><input type="checkbox" checked={selected.has(index)} onChange={event => { const next = new Set(selected); if (event.target.checked) next.add(index); else next.delete(index); setSelected(next); }} />{shot.title || `镜头 ${index + 1}`}</label>)}<span className="quiet">不选择时自动生成一条 ≤10 秒样片</span></div>}
    {samples.map((sample, index) => <section key={sample.id}><video controls src={sample.url} aria-label={`真实渲染样片 ${index + 1}`} /><p className="sub">{sample.original_name} · 文件 #{sample.id}</p><Button variant="primary" disabled={approvedIds.includes(sample.id)} onClick={() => approve(sample.id)}>{approvedIds.includes(sample.id) ? "样片已通过" : "样片通过"}</Button></section>)}
    {approved && <p className="video-project-note">连续样片已人工通过，可以进入完整成片。</p>}
    {error && <p className="video-project-error" role="alert">{error}</p>}
  </div>;
}

function remotionTimelineClips(snapshot: ProjectSnapshot, files: ProjectFile[], benchmark: boolean) {
  const durations = snapshot.shots.map(shot => {
    const file = files.find(item => item.id === shot.fileId);
    if (!benchmark && file?.kind === "video") return fileDuration(file) || Number(shot.duration) || 0;
    return effectiveShotDuration(shot, files) || Number(shot.duration) || 0;
  });
  if (!benchmark && snapshot.rhythm === "旁白驱动") {
    const voiceDuration = fileDuration(files.find(file => file.id === snapshot.voiceFileId));
    const fixed = durations.reduce((total, duration, index) => total + (files.find(file => file.id === snapshot.shots[index].fileId)?.kind === "video" ? duration : 0), 0);
    const adjustable = durations.reduce((total, duration, index) => total + (files.find(file => file.id === snapshot.shots[index].fileId)?.kind === "video" ? 0 : duration), 0);
    if (voiceDuration && adjustable > 0 && voiceDuration >= fixed) {
      const scale = (voiceDuration - fixed) / adjustable;
      snapshot.shots.forEach((shot, index) => {
        if (files.find(file => file.id === shot.fileId)?.kind !== "video") durations[index] *= scale;
      });
    }
  }
  let cursor = 0;
  const clips = snapshot.shots.map((shot, index) => {
    const start = cursor;
    const end = start + durations[index];
    cursor = end;
    return { shot, index, start, end, duration: durations[index], file: files.find(file => file.id === shot.fileId) };
  });
  return { clips, total: cursor };
}

export function RemotionTimeline({ task, snapshot, files, update, save }: { task: Task; snapshot: ProjectSnapshot; files: ProjectFile[]; update: SnapshotUpdate; save: () => Promise<Task> }) {
  const benchmark = task.source?.project_type === "benchmark";
  const { clips, total } = remotionTimelineClips(snapshot, files, benchmark);
  const [selected, setSelected] = useState(0);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const activeIndex = Math.min(selected, Math.max(0, clips.length - 1));
  const clip = clips[activeIndex];
  const music = files.find(file => file.id === snapshot.bgmFileId);
  const voice = files.find(file => file.id === snapshot.voiceFileId);

  function patchShot(values: Partial<ProjectShot>, timing = false) {
    if (!clip) return;
    update({
      shots: snapshot.shots.map((shot, index) => index === activeIndex ? {
        ...shot,
        ...values,
        ...(timing ? { confirmed: false, timing_source: "manual" } : {}),
      } : shot),
      sampleApprovedFileIds: [],
      sampleApprovedFileId: undefined,
      finalApprovedFileId: undefined,
      ...(timing ? { musicConfirmed: false } : {}),
    });
    setMessage("时间线修改已保留为本机草稿，保存后用于下一次真实渲染；旧样片和成片文件未删除。");
  }

  async function persist() {
    setSaving(true); setMessage("");
    try {
      const saved = await save();
      setMessage(`时间线已保存到原项目 · 版本 ${saved.source?.yingxu?.revision || 0}`);
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "时间线保存失败"); }
    finally { setSaving(false); }
  }

  if (!clips.length) return <div className="video-project-original"><strong>Remotion 时间线</strong><p className="quiet">还没有分镜，返回上一步新增后再检查。</p></div>;
  const track = (kind: "visual" | "text") => <div className="video-project-actions" style={{ flexWrap: "nowrap", minWidth: "max-content" }}>{clips.map(item => <button type="button" key={item.shot.id || item.index} className={`button ${item.index === activeIndex ? "active" : ""}`} aria-label={`${kind === "visual" ? "时间线镜头" : "字幕镜头"} ${item.index + 1}`} onClick={() => setSelected(item.index)} style={{ width: `${Math.max(8, total ? item.duration / total * 100 : 100)}%`, minWidth: 44, textAlign: "left", overflow: "hidden" }}><strong>{item.index + 1}. {kind === "visual" ? item.shot.title || `镜头 ${item.index + 1}` : item.shot.text || "无旁白"}</strong><small style={{ display: "block" }}>{item.start.toFixed(2)}–{item.end.toFixed(2)} 秒</small></button>)}</div>;
  return <div className="video-project-original">
    <div className="card-head"><div><strong>1 · Remotion 应用内时间线</strong><p className="sub">直接读取当前分镜与素材，按真实渲染顺序累计；总长 {total.toFixed(2)} 秒。选择镜头可预览和编辑。</p></div><Badge>{clips.length} 镜</Badge></div>
    <div style={{ overflowX: "auto" }}><strong>画面轨道</strong>{track("visual")}<strong>字幕／旁白轨道</strong>{track("text")}<strong>音乐轨道</strong><div className="video-project-shot">{music ? `${music.original_name} · #${music.id}` : "未选择背景音乐"}</div></div>
    {clip && <div className="video-project-compare">
      <section><h3>镜头 {activeIndex + 1} · 当前真实素材</h3>{clip.file?.kind === "video" ? <video controls src={clip.file.url} aria-label="时间线当前镜头" /> : clip.file ? <img src={clip.file.url} alt="时间线当前镜头素材" style={{ maxWidth: "100%" }} /> : <div className="video-project-shot-preview">Remotion 代码镜头 · 尚未生成独立素材</div>}{clip.file ? <p className="sub">{clip.file.original_name} · 文件 #{clip.file.id}</p> : <p className="quiet">将按当前画面描述和风格生成代码。</p>}{benchmark && clip.shot.audio_source === "replace" && <p>替换旁白：{files.find(file => file.id === clip.shot.narrationFileId)?.original_name || "缺少音频"}</p>}{!benchmark && voice && <p>整片旁白：{voice.original_name} · #{voice.id}</p>}</section>
      <section><div className="video-project-field"><label className="video-project-field-label" htmlFor="timeline-title">镜头标题</label><input id="timeline-title" className="input" value={clip.shot.title || ""} onChange={event => patchShot({ title: event.target.value })} /></div><div className="video-project-field"><label className="video-project-field-label" htmlFor="timeline-text">字幕／旁白</label><textarea id="timeline-text" className="textarea" value={clip.shot.text || ""} onChange={event => patchShot({ text: event.target.value })} /></div><div className="video-project-field"><label className="video-project-field-label" htmlFor="timeline-duration">镜头时长（秒）</label><input id="timeline-duration" className="input" type="number" min="0.1" max="3600" step="0.1" value={Number(clip.duration.toFixed(3))} disabled={!benchmark && clip.file?.kind === "video"} onChange={event => { const duration = Number(event.target.value); if (duration > 0) patchShot({ duration, ...(benchmark ? { duration_choice: "original" as const } : {}) }, true); }} />{!benchmark && clip.file?.kind === "video" ? <p className="sub">原创实拍时长由真实文件决定，不能在此伪改。</p> : <p className="sub">后续镜头按顺序重新累计；旧样片／成片验收已失效，文件仍保留。</p>}</div>{benchmark && <div className="video-project-field"><label className="video-project-field-label" htmlFor="timeline-trim">素材截取起点（秒）</label><input id="timeline-trim" className="input" type="number" min="0" step="0.1" value={clip.shot.trim_start || 0} onChange={event => { const start = Number(event.target.value); if (start >= 0) patchShot({ trim_start: start, source_start_seconds: start, confirmed: false }, true); }} /></div>}<div className="video-project-field"><label className="video-project-field-label" htmlFor="timeline-description">画面描述</label><textarea id="timeline-description" className="textarea" value={clip.shot.desc || ""} onChange={event => patchShot({ desc: event.target.value, confirmed: false, needsRegeneration: true })} /></div></section>
    </div>}
    <div className="video-project-actions"><Button disabled={saving} onClick={() => void persist()}>{saving ? "正在保存时间线…" : "保存时间线修改"}</Button></div>
    {message && <p className="video-project-note" role="status">{message}</p>}
    <details><summary>可选：外部 Remotion Studio 代码调试</summary><p className="sub">本页时间线无需外部服务，也不会嵌入 iframe。需要检查生成的 TSX 时，在本机项目 `remotion-app` 目录运行 `npm run dev`（即 `remotion studio`），再打开命令输出的本机地址；外部 Studio 不会自动接收此处编辑，正式结果仍以本页保存后的真实渲染为准。</p></details>
  </div>;
}

export function FinalStage({ task, snapshot, update, save, onBack, requireSample = false }: {
  task: Task;
  snapshot: ProjectSnapshot;
  update: SnapshotUpdate;
  save: () => Promise<Task>;
  onBack: () => void;
  requireSample?: boolean;
}) {
  const navigate = useNavigate();
  const { refresh } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const files = task.files as ProjectFile[];
  const deliveredId = Number(task.source?.yingxu_handoff?.file_id || 0);
  const finalCandidates = files.filter(file => file.kind === "video" && (file.id === snapshot.finalFileId || file.id === deliveredId || /yingxu-final/i.test(file.original_name)));
  const final = finalCandidates.find(file => file.id === snapshot.finalFileId) || finalCandidates.find(file => file.id === deliveredId);
  const finalApproved = Boolean(final && snapshot.finalApprovedFileId === final.id);
  const sampleApprovedForRender = !requireSample || sampleApproved(snapshot);
  const renderJob = useProjectJob<ProjectFile>(task.content_id, "project.render", async result => {
    await refresh();
    update({ finalFileId: result.id, finalApprovedFileId: undefined });
  }, Number(task.source?.yingxu?.revision || 0));

  async function render() {
    setBusy(true); setError("");
    try {
      const saved = await save();
      await renderJob.startAndWait(`/api/tasks/${task.content_id}/yingxu-render`, {
        revision: saved.source?.yingxu?.revision || 0, preview: false,
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "渲染失败"); }
    finally { setBusy(false); }
  }

  async function handoff() {
    if (!final || !finalApproved) return;
    setBusy(true); setError("");
    try {
      const saved = await save();
      const result = await api<Task>(`/api/tasks/${task.content_id}/yingxu-handoff`, jsonOptions("POST", {
        file_id: final.id, revision: saved.source?.yingxu?.revision || 0,
      }));
      const batch = result.source?.yingxu_handoff?.review_batch_id;
      navigate(batch ? `/review?batch_id=${batch}` : "/review");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "交付失败"); }
    finally { setBusy(false); }
  }

  return <Card>
    <div className="card-head"><div><h2>合成与验收 <Help title="最后检查"><p>先检查镜头、字幕、旁白和音乐，再生成、预览并人工验收完整成片。</p></Help></h2><p className="sub">先检查时间线，再生成、预览并验收完整成片。</p></div><Badge tone={finalApproved ? "green" : "orange"}>{finalApproved ? "已验收" : "待验收"}</Badge></div>
    <RemotionTimeline task={task} snapshot={snapshot} files={files} update={update} save={save} />
    <div className="video-project-actions"><Button variant="primary" disabled={busy || renderJob.busy || !snapshot.shots.length || !sampleApprovedForRender} onClick={() => void render()}>{renderJob.busy ? "后台生成完整成片…" : "时间线检查完成，生成完整成片"}</Button></div>
    <ProjectJobStatus job={renderJob.job} label="Remotion 完整成片" error={renderJob.error} />
    {!sampleApprovedForRender && <p className="sub">请返回生产画面，先生成并确认真实样片。</p>}
    <section><h3>2 · 完整成片预览</h3><p className="sub">检查画面、声音、字幕和整片节奏</p>{finalCandidates.length > 0 && <label className="video-project-field">成片版本<select className="input" aria-label="成片版本" value={final?.id || ""} onChange={event => update({ finalFileId: Number(event.target.value), finalApprovedFileId: undefined })}>{finalCandidates.map(file => <option value={file.id} key={file.id}>{file.original_name} · #{file.id}</option>)}</select></label>}{final ? <><video controls src={final.url} aria-label="当前项目成片" /><p className="sub">{final.original_name} · 文件 #{final.id}</p></> : <p className="quiet">完整成片生成后在此预览；不会把上传的单镜素材误当成成片。</p>}<div className="video-project-actions"><Button onClick={onBack}>返回修改</Button><Button variant="primary" disabled={!final || finalApproved} onClick={() => final && update({ finalApprovedFileId: final.id })}>验收通过</Button></div></section>
    {finalApproved && <div className="video-project-note"><strong>3 · 成片已验收</strong><p>选择下载或推送到发布中心。推送发布中心不等于公开发布。</p><div className="video-project-actions">{final && <a className="button" href={final.download_url || `${final.url}?download=1`} download>下载成片</a>}<Button variant="primary" onClick={() => void handoff()}>推送到发布中心</Button></div></div>}
    <div className="video-project-actions"><Button onClick={onBack}>← 上一步</Button></div>
    {error && <p className="video-project-error" role="alert">{error}</p>}
  </Card>;
}

interface VideoTemplate {
  key: string;
  name: string;
  category: string;
  status: string;
  preview_url: string;
  preview_video_url?: string;
  description: string;
}

type CustomStyle = NonNullable<ProjectSnapshot["customStyles"]>[number];

function customStylePrompt(style: CustomStyle) {
  return [
    `画风：${style.name}`,
    `画面与材质：${style.visualStyle || style.description}`,
    `配色与字体：${style.palette}；${style.typography}`,
    `运动与转场：${style.motion}`,
    style.avoid ? `禁忌：${style.avoid}` : "",
    style.visualAnalyzedFileId ? `视觉证据：Kimi 已逐张读取项目参考图 #${style.visualAnalyzedFileId} 并结合文字要求整理` : "",
  ].filter(Boolean).join("\n");
}

export function StyleLibrary({ task, snapshot, update, onStyleChange }: { task: Task; snapshot: ProjectSnapshot; update: (patch: Partial<ProjectSnapshot>) => void; onStyleChange?: () => void }) {
  const { refresh } = useApp();
  const [templates, setTemplates] = useState<VideoTemplate[]>([]);
  const [preview, setPreview] = useState<VideoTemplate | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const emptyStyle: Omit<CustomStyle, "id"> = { name: "", description: "", palette: "", typography: "", motion: "", referenceFileIds: [] };
  const [custom, setCustom] = useState(emptyStyle);
  const customStyles = snapshot.customStyles || [];
  const currentStyleName = customStyles.find(item => `custom:${item.id}` === snapshot.style)?.name || snapshot.style || "未选择";
  useEffect(() => {
    void api<{ templates: VideoTemplate[] }>("/api/video-templates").then(result => setTemplates(result.templates || [])).catch(cause => setError(cause instanceof Error ? cause.message : "模板读取失败"));
  }, []);
  const referenceJob = useProjectJob<{ visualStyle: string; writingStyle?: string; avoid?: string; palette: string; typography: string; motion: string; visualAnalyzedFileId: number }>(task.content_id, "project.style_reference_analysis", result => {
    setCustom(value => ({ ...value, description: result.visualStyle, visualStyle: result.visualStyle, writingStyle: result.writingStyle, avoid: result.avoid, palette: result.palette, typography: result.typography, motion: result.motion, visualAnalyzedFileId: result.visualAnalyzedFileId }));
  }, Number(task.source?.yingxu?.revision || 0));
  const importJob = useProjectJob<CustomStyle>(task.content_id, "project.style_import", async style => {
    await refresh();
    if (customStyles.some(item => item.id === style.id)) return;
    changedStyle({
      customStyles: [...customStyles.filter(item => item.id !== style.id), style],
      style: `custom:${style.id}`,
      template: `custom:${style.id}`,
      reference: style.description,
      effectPrompt: customStylePrompt(style),
      styleSuggestionRequested: false,
    });
  }, Number(task.source?.yingxu?.revision || 0));
  const operationBusy = busy || referenceJob.busy || importJob.busy;

  function changedStyle(patch: Partial<ProjectSnapshot>) {
    update({
      ...patch,
      previousStyle: snapshot.style,
      storyboardHistory: snapshot.shots.length ? [...(snapshot.storyboardHistory || []), snapshot.shots] : snapshot.storyboardHistory,
      shots: snapshot.shots.map(shot => ({ ...shot, confirmed: false, needsRegeneration: true })),
      sampleFileIds: [],
      sampleApprovedFileIds: [],
      sampleApprovedFileId: undefined,
      finalApprovedFileId: undefined,
    });
    onStyleChange?.();
  }

  function choose(generateSuggestions: boolean) {
    if (!preview) return;
    changedStyle({ style: preview.key, template: preview.key, reference: preview.description, effectPrompt: preview.description, styleSuggestionRequested: generateSuggestions });
    setPreview(null);
  }

  function selectCustom(style: CustomStyle) {
    changedStyle({ style: `custom:${style.id}`, template: `custom:${style.id}`, reference: style.description, effectPrompt: customStylePrompt(style), styleSuggestionRequested: false });
  }

  function createCustom() {
    if (!custom.name.trim() || !custom.description.trim()) { setError("请填写风格名称和画面与材质要求"); return; }
    const id = globalThis.crypto?.randomUUID?.() || `style-${Date.now()}`;
    const style: CustomStyle = { ...custom, id, name: custom.name.trim(), description: custom.description.trim() };
    changedStyle({ customStyles: [...customStyles, style], style: `custom:${style.id}`, template: `custom:${style.id}`, reference: style.description, effectPrompt: customStylePrompt(style), styleSuggestionRequested: false });
    setCustom(emptyStyle);
    setCreating(false);
    setError("");
  }

  async function uploadReference(file: File) {
    setBusy(true); setError("");
    try {
      const result = await uploadProjectFile(task, file, "asset");
      setCustom(value => ({ ...value, referenceFileIds: [...value.referenceFileIds, result.id], visualAnalyzedFileId: undefined }));
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "参考图片上传失败"); }
    finally { setBusy(false); }
  }

  async function analyzeReference() {
    const fileId = custom.referenceFileIds.at(-1);
    if (!fileId) { setError("请先上传参考图片"); return; }
    setBusy(true); setError("");
    try {
      await referenceJob.startAndWait(`/api/tasks/${task.content_id}/style-reference-analysis`, {
        revision: Number(task.source?.yingxu?.revision || 0),
        file_id: fileId,
        name: custom.name,
        description: custom.description,
        palette: custom.palette,
        typography: custom.typography,
        motion: custom.motion,
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Kimi 参考图分析失败"); }
    finally { setBusy(false); }
  }

  async function importStyle(file: File) {
    setBusy(true); setError("");
    try {
      const archive = await uploadProjectFile(task, file, "asset");
      await importJob.startAndWait(`/api/tasks/${task.content_id}/style-import`, {
        revision: Number(task.source?.yingxu?.revision || 0),
        file_id: archive.id,
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "风格 ZIP 识别失败"); }
    finally { setBusy(false); }
  }

  const changing = Boolean(preview && snapshot.style && preview.key !== snapshot.style && snapshot.shots.length);
  return <Card>
    <div className="card-head"><div><h2>1 · 确定画风 <Help title="画面风格"><p>可预览内置画风，也可用文字和参考图片创建自己的风格。</p><p>AI 编导与 Remotion 代码 Agent 会收到同一份文字风格要求。</p></Help></h2><p className="sub">先确定整条视频的视觉规范，再生成或修改分镜。</p></div><Badge>{currentStyleName}</Badge></div>
    <div className="video-project-actions"><Button onClick={() => { setCreating(true); setError(""); }}>＋ 创建我的风格</Button><UploadButton label={importJob.busy ? "后台识别风格…" : "导入风格 ZIP"} accept=".zip,application/zip" disabled={operationBusy} onFile={file => void importStyle(file)} /></div>
    <p className="sub">ZIP 需包含 style.json 和 references/ 图片；Kimi CLI 逐张读取图片后生成视觉与写作风格。</p>
    <ProjectJobStatus job={importJob.job} label="风格 ZIP 导入" error={importJob.error} />
    {customStyles.length > 0 && <section><h3>我的风格</h3><div className="video-project-shot-grid">{customStyles.map(style => { const reference = (task.files as ProjectFile[]).find(file => file.id === style.referenceFileIds[0]); return <button type="button" className={`video-project-shot ${snapshot.style === `custom:${style.id}` ? "active" : ""}`} key={style.id} onClick={() => selectCustom(style)}>{reference && <img src={reference.url} alt={`${style.name}参考图`} />}<strong>{style.name}</strong><small className="video-project-style-description" title={style.description}>{style.description}</small>{snapshot.style === `custom:${style.id}` && <span className="video-project-required">✓ 当前选择</span>}</button>; })}</div></section>}
    <section><h3>内置画风</h3><div className="video-project-shot-grid">{templates.map(template => <button type="button" className={`video-project-shot ${snapshot.style === template.key ? "active" : ""}`} key={template.key} onClick={() => setPreview(template)}><img src={template.preview_url} alt={`${template.name}真实渲染预览`} /><strong>{template.name}</strong><small>{template.category} · {template.status === "stable" ? "稳定" : "草稿"}</small>{snapshot.style === template.key && <span className="video-project-required">✓ 当前选择</span>}</button>)}</div></section>
    {snapshot.styleSuggestionRequested && <div className="video-project-note">画风已保留。点击“AI 生成分镜方案”查看新候选；采用前原分镜不变。</div>}
    {preview && <Modal open onOpenChange={() => setPreview(null)} title={preview.name} description="真实模板预览">
      <h3>参考视频</h3>{preview.preview_video_url ? <video controls src={preview.preview_video_url} style={{ width: "100%" }} /> : <div className="video-project-shot-preview">当前模板没有独立参考视频，真实渲染预览如下图</div>}
      <h3>参考图片</h3><img src={preview.preview_url} alt={`${preview.name}预览`} style={{ width: "100%" }} />
      <p>{preview.description}</p>
      {changing && <div className="video-project-note"><strong>更换画风会影响已有内容</strong><p>旁白、时间码和镜头顺序保留；画面描述、视觉参考、样片和已生成画面需要检查。旧版本保留供对比。</p></div>}
      <div className="video-project-actions"><Button variant="primary" onClick={() => choose(false)}>{changing ? "保留现有内容，逐镜检查" : "使用这个画风"}</Button>{changing && <Button onClick={() => choose(true)}>按新风格提出修改建议</Button>}</div>
    </Modal>}
    {creating && <Modal open onOpenChange={() => setCreating(false)} title="创建我的风格" description="保存到当前项目，并作为 AI 编导和 Remotion 代码的统一视觉要求。" wide>
      <div className="video-project-field"><label className="video-project-field-label" htmlFor="custom-style-name">风格名称</label><input id="custom-style-name" className="input" value={custom.name} onChange={event => setCustom({ ...custom, name: event.target.value })} placeholder="例如：品牌科技风" /></div>
      <div className="video-project-field"><label className="video-project-field-label" htmlFor="custom-style-description">画面与材质</label><textarea id="custom-style-description" className="textarea" value={custom.description} onChange={event => setCustom({ ...custom, description: event.target.value })} placeholder="画面包含哪些元素、构图和材质？" /></div>
      <div className="video-project-field"><label className="video-project-field-label" htmlFor="custom-style-palette">配色与字体</label><input id="custom-style-palette" className="input" value={custom.palette} onChange={event => setCustom({ ...custom, palette: event.target.value })} placeholder="例如：深蓝与白色" /><input className="input" aria-label="字体要求" value={custom.typography} onChange={event => setCustom({ ...custom, typography: event.target.value })} placeholder="例如：粗体无衬线，标题醒目" /></div>
      <div className="video-project-field"><label className="video-project-field-label" htmlFor="custom-style-motion">运动与转场</label><textarea id="custom-style-motion" className="textarea" value={custom.motion} onChange={event => setCustom({ ...custom, motion: event.target.value })} placeholder="例如：线框逐步绘制，镜头平滑切换" /></div>
      <div className="video-project-original"><strong>参考图片 · 可选</strong><p className="sub">Kimi CLI 可逐张读取参考图，提炼构图、配色、排版和运动建议；结果进入上方可编辑字段，保存后汇入分镜和 Remotion 风格提示。</p><div className="video-project-actions"><UploadButton label="上传参考图片" accept="image/*" disabled={operationBusy} onFile={file => void uploadReference(file)} /><Button disabled={operationBusy || !custom.referenceFileIds.length} onClick={() => void analyzeReference()}>{referenceJob.busy ? "后台分析参考图…" : "Kimi 分析参考图"}</Button></div><p className="sub">已上传 {custom.referenceFileIds.length} 张{custom.visualAnalyzedFileId ? ` · 已分析 #${custom.visualAnalyzedFileId}` : " · 尚未分析"}</p>{custom.visualAnalyzedFileId && <p className="video-project-note" role="status">Kimi 已分析图片 #{custom.visualAnalyzedFileId}；请检查并编辑分析结果后再保存。</p>}</div>
      <ProjectJobStatus job={referenceJob.job} label="Kimi 参考图分析" error={referenceJob.error} />
      {error && <p className="video-project-error" role="alert">{error}</p>}
      <div className="video-project-dialog-actions"><Button onClick={() => setCreating(false)}>取消</Button><Button variant="primary" disabled={operationBusy} onClick={createCustom}>保存并使用风格</Button></div>
    </Modal>}
    {error && !creating && <p className="video-project-error" role="alert">{error}</p>}
  </Card>;
}
