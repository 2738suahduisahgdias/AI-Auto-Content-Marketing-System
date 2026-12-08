import LocalFileButton from '../components/LocalFileButton';
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, FileVideo, FolderOpen, RotateCcw, ShieldCheck, Upload, Wrench, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useApp } from "@/AppContext";
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, PageHeader, Progress, Textarea } from "@/components/ui";
import { api, errorText, jsonOptions, uploadOptions } from "@/lib/api";
import "./Review.css";

const activeJobs = new Set(["queued", "leased", "running", "retry_wait"]);
const severityTone = (severity: string) => severity === "error" || severity === "high" ? "red" : severity === "warning" ? "orange" : "blue";
const reviewStages: Record<string, string> = {
  queued: "等待媒体预审", probe: "读取媒体信息", technical_checks: "技术检查", ocr_extract: "OCR 抽帧",
  ocr_frames_extracted: "OCR 抽帧完成", ocr_recognize: "OCR 识别", ocr_complete: "OCR 识别完成",
  save_report: "保存审核报告", item_complete: "本视频处理完成", review_complete: "机器预审完成",
  safe_transcode: "安全转码", candidate_created: "候选文件已生成", candidate_review: "候选文件复审", repair_complete: "安全转码与复审完成",
};
const reviewStage = (stage?: string) => {
  if (!stage) return "等待任务状态";
  if (stage.startsWith("candidate_review:")) return `候选复审 · ${reviewStages[stage.split(":").pop() || ""] || stage}`;
  return reviewStages[stage] || reviewStages[stage.split(":").pop() || ""] || stage;
};

export default function Review() {
  const { notify, refresh } = useApp();
  const [params,setParams] = useSearchParams();
  const requestedBatch = params.get("batch_id") || undefined;
  const loadedBatch = useRef<string | undefined>(undefined);
  const [batch, setBatch] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [folder, setFolder] = useState("");
  const [rules, setRules] = useState<any>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async (batchId?: string) => {
    try {
      const selectedBatch = batchId || requestedBatch;
      const data = await api(`/api/review/bootstrap${selectedBatch ? `?batch_id=${encodeURIComponent(selectedBatch)}` : ""}`);
      setBatch(data.batch);
      setJobs(data.jobs || []);
      const changed = loadedBatch.current !== data.batch?.id;
      loadedBatch.current = data.batch?.id;
      setRules((current: any) => changed ? data.batch?.rules || data.default_rules : current || data.batch?.rules || data.default_rules);
      setError("");
    } catch (err) { setError(errorText(err)); }
  }, [requestedBatch]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const active = Boolean(batch?.status === "reviewing" || batch?.items?.some((item: any) => item.status === "reviewing") || jobs.some(job => activeJobs.has(job.status)));
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => void load(batch?.id), 3000);
    return () => window.clearInterval(timer);
  }, [active, batch?.id, load]);

  const execute = async (key: string, action: () => Promise<any>, success: string) => {
    if (busy) return null;
    setBusy(key); setError("");
    try {
      const result = await action();
      if (result?.items && result?.id) {setRules(result.rules);setParams({batch_id:result.id});await load(result.id);} else await load(batch?.id);
      await refresh();
      notify(success);
      return result;
    } catch (err) { setError(errorText(err)); return null; }
    finally { setBusy(""); }
  };
  const create = (upload: boolean) => execute("create", () => api("/api/review/batches", jsonOptions("POST", { folder, upload, rules }),), upload ? "上传批次已创建，请选择视频" : "已读取文件夹，开始选择审核方式");
  const uploadFiles = async () => {
    if (!batch || !files.length) return;
    for (const file of files) {
      const result = await execute("upload-" + file.name, () => api(`/api/review/uploads?batch_id=${batch.id}&filename=${encodeURIComponent(file.name)}`, uploadOptions(file)), `${file.name} 已上传`);
      if (!result) return;
    }
    setFiles([]); if (fileInput.current) fileInput.current.value = "";
  };
  const start = () => execute("start", () => api(`/api/review/batches/${batch.id}/start`, jsonOptions("POST", {rules})), "机器预审已开始，完成后请人工终审");
  const decide = (item: any, decision: string) => execute(decision + item.id, () => api(`/api/review/items/${item.id}/decide`, jsonOptions("POST", { decision })), decision === "approved" ? "已人工通过，成片已进入发布 Agent 队列" : "已驳回并保留原文件");
  const approveEligible = async () => {
    for (const item of batch.items) {
      if (item.decision === "approved") continue;
      const blocking = (item.report?.issues || []).some((issue: any) => issue.severity === "error");
      if (!blocking && Object.keys(item.report || {}).length && !item.delivery?.stale && item.status !== "reviewing") {
        const result = await execute("batch-" + item.id, () => api(`/api/review/items/${item.id}/decide`, jsonOptions("POST", { decision: "approved" })), "无阻断项视频已人工通过");
        if (!result) return;
      }
    }
  };
  const repair = (item: any) => execute("repair-" + item.id, () => api(`/api/review/items/${item.id}/repair`, jsonOptions("POST")), "安全转码完成，已重新预审，请终审");
  const counts = batch?.counts || {};
  const machineTotal = counts.total || 0;
  const machineCompleted = batch?.items?.filter((item: any) => !["queued", "reviewing"].includes(item.status)).length || 0;
  const scanJob = jobs.find(job => job.kind === "review.scan" && job.aggregate_id === batch?.id);
  const machineProgress = scanJob?.progress ?? (machineTotal ? machineCompleted / machineTotal : 0);
  return <div className="review-page">
    <PageHeader eyebrow="VIDEO REVIEW AGENT" title="短视频审核中心" description="批量读取上传文件或本地文件夹。机器给证据，你做终审；原文件始终不变。" actions={batch?.items?.some((item: any) => item.decision === "approved" && !item.delivery?.stale) ? <Link className="button button-primary" to={`/publish?kind=video&id=${batch.items.find((item:any)=>item.decision==='approved'&&!item.delivery?.stale)?.id || ''}`}>交给发布 Agent</Link> : undefined} />
    {batch?.items?.[0]?.delivery && <Card><h2>映序成片已自动带入</h2><p>{batch.items[0].delivery.title || batch.items[0].delivery.content_id} · 文件 #{batch.items[0].delivery.file_id} · 制作版本 {batch.items[0].delivery.revision}</p><p>引用本地成片，无需重新上传。默认只做本地技术预审；OCR 与 AI 风险分析可按需开启，需要对应本地软件或模型配置。</p><Link className="button" to={'/tasks/'+batch.items[0].delivery.content_id}>返回映序制作</Link>{batch.items[0].delivery.stale && <ErrorBox>{batch.items[0].delivery.reason}</ErrorBox>}</Card>}
    <div className="review-layout"><aside className="review-controls">
      <Card><details open={!batch?.items?.[0]?.delivery}><summary>1. 选择或切换内容来源</summary><Field label="本地文件夹 A" hint="只扫描当前目录的视频，不递归，不修改原文件"><Input value={folder} onChange={event => setFolder(event.target.value)} placeholder="例如：/Volumes/EXTERNAL_USB/kimi/videos" /></Field><LocalFileButton folder onSelect={setFolder} disabled={Boolean(busy)}/><div className="button-row"><Button disabled={!folder || Boolean(busy)} onClick={() => void create(false)}><FolderOpen size={15} />读取文件夹</Button><Button disabled={Boolean(busy)} onClick={() => void create(true)}><Upload size={15} />新建上传批次</Button></div>{batch?.source_folder?.includes("review-uploads") && <div className="upload-panel"><input ref={fileInput} type="file" multiple accept=".mp4,.mov,.webm,.mkv" onChange={event => setFiles([...(event.target.files || [])])} /><Button disabled={!files.length || Boolean(busy)} onClick={() => void uploadFiles()}>上传 {files.length || ""} 个视频</Button></div>}<p className="muted small">{batch?.source_folder || "尚未选择来源"}</p></details></Card>
      {rules && <Card><h2>机器预审</h2><details><summary>调整审核规则与可选检查</summary><div className="form-grid"><Field label="目标宽"><Input type="number" value={rules.target_width} onChange={event => setRules({ ...rules, target_width: Number(event.target.value) })} /></Field><Field label="目标高"><Input type="number" value={rules.target_height} onChange={event => setRules({ ...rules, target_height: Number(event.target.value) })} /></Field></div><Field label="最长时长（秒）"><Input type="number" value={rules.max_duration} onChange={event => setRules({ ...rules, max_duration: Number(event.target.value) })} /></Field><Field label="黑帧阈值（秒）"><Input type="number" step="0.1" value={rules.black_min_duration} onChange={event => setRules({ ...rules, black_min_duration: Number(event.target.value) })} /></Field><Field label="静音阈值（秒）"><Input type="number" step="0.1" value={rules.silence_min_duration} onChange={event => setRules({ ...rules, silence_min_duration: Number(event.target.value) })} /></Field><label className="check-row"><input type="checkbox" checked={rules.check_ocr} onChange={event => setRules({ ...rules, check_ocr: event.target.checked })} />OCR 字幕越界检查</label><label className="check-row"><input type="checkbox" checked={rules.ai_risk} onChange={event => setRules({ ...rules, ai_risk: event.target.checked })} />AI 风险证据分析</label></details><Button variant="primary" title={!batch?.items?.length ? "先选择或上传待审核视频" : active ? "当前预审完成后可重新检查" : undefined} disabled={!batch?.items?.length || active || Boolean(busy)} onClick={() => void start()}><RotateCcw size={15} />{active ? "机器预审中…" : "开始机器预审"}</Button></Card>}
      <Card><h2>批次进度</h2><p className="review-progress-count">机器预审完成 {machineCompleted}/{machineTotal}</p>{machineTotal > 0 && <><Progress value={machineProgress} /><p className="muted small">{scanJob ? `${reviewStage(scanJob.stage)} · ${Math.round(machineProgress * 100)}%` : "按已保存的审核项状态计算"}</p></>}<div className="review-counts"><span>总数 <strong>{counts.total || 0}</strong></span><span>待终审 <strong>{counts.needs_review || 0}</strong></span><span>通过 <strong>{counts.approved || 0}</strong></span><span>驳回/失败 <strong>{(counts.rejected || 0) + (counts.failed || 0)}</strong></span></div><Button disabled={!batch?.items?.some((item: any) => Object.keys(item.report || {}).length && !item.delivery?.stale && item.status !== "reviewing" && item.decision !== "approved" && !(item.report.issues || []).some((issue: any) => issue.severity === "error")) || Boolean(busy)} onClick={() => void approveEligible()}><ShieldCheck size={15} />通过全部无阻断项</Button></Card>
    </aside><section className="review-items">{error && <ErrorBox>{error}</ErrorBox>}{jobs.slice(0, 6).map(job => { const completed = job.result?.progress?.completed ?? (job.status === "succeeded" ? 1 : 0); const total = job.result?.progress?.total ?? 1; return <div className="review-job" key={job.id}><div className="review-job-head"><span>{job.kind === "review.repair" ? "安全转码并复审" : job.kind === "review.ai" ? "AI 风险分析" : "机器预审"} · {reviewStage(job.stage)}</span><Badge tone={job.status === "failed" ? "red" : job.status === "succeeded" ? "green" : "orange"}>{job.status}</Badge></div>{job.kind === "review.repair" && <><Progress value={job.progress ?? 0} /><p>处理完成 {completed}/{total} · {Math.round((job.progress ?? 0) * 100)}%</p></>}{job.error?.message && <p>{job.error.message}<br />{job.error.action}</p>}</div>; })}{!batch?.items?.length ? <Empty title="先选择文件夹或上传视频" description="机器预审完成后，这里会显示每个视频的问题、时间点与修复建议。" /> : batch.items.map((item: any) => <ReviewItem key={item.id} item={item} busy={busy} onDecide={decide} onRepair={repair} />)}</section></div>
  </div>;
}

function ReviewItem({ item, busy, onDecide, onRepair }: { item: any; busy: string; onDecide: (item: any, decision: string) => void; onRepair: (item: any) => void }) {
  const [expanded, setExpanded] = useState(false);
  const issues = item.report?.issues || [];
  const risks = item.ai_risk?.risks || [];
  const ocrCoverage = item.report?.ocr_coverage;
  const ocrCoverageName = ({ partial_sampling: "部分抽样", full_timeline_sampling: "完整时间轴均匀抽样", unavailable: "识别未完成", skipped: "未执行", not_applicable: "不适用" } as Record<string, string>)[ocrCoverage?.coverage_status] || "旧报告未记录";
  return <Card className={`review-item ${item.decision}`}><div className="review-item-head"><div><FileVideo size={18} /><div><h3>{item.delivery?.title || item.source_path.split("/").pop()}</h3><details><summary>查看文件位置</summary>{item.source_path}</details></div></div><Badge tone={item.decision === "approved" ? "green" : item.decision === "rejected" || item.status === "failed" ? "red" : "orange"}>{item.decision === "approved" ? "人工已通过" : item.decision === "rejected" ? "已驳回" : item.status === "reviewing" ? "预审中" : item.status === "failed" ? "预审失败" : "待人工终审"}</Badge></div>{item.delivery?.stale && <ErrorBox>{item.delivery.reason}</ErrorBox>}{item.delivery && <video controls preload="metadata" style={{maxWidth:'100%',maxHeight:560,width:'auto'}} src={'/api/files/'+item.delivery.file_id+'/media'}/>}<div className="review-metrics"><span>技术检查 <strong>{({passed:"已通过",failed:"未通过",warning:"需检查"} as Record<string,string>)[item.report?.status] || item.report?.status || "未执行"}</strong></span><span>问题 <strong>{issues.length}</strong></span><span>AI 风险 <strong>{item.ai_risk && Object.keys(item.ai_risk).length && !item.ai_risk.skipped && item.ai_risk.evidence_scope !== "模型未返回该视频风险分析" ? risks.length : "未完成"}</strong></span></div>{ocrCoverage && !["skipped", "not_applicable"].includes(ocrCoverage.coverage_status) && <div className="review-ocr-coverage"><strong>OCR 时间轴覆盖 {(Number(ocrCoverage.time_coverage_ratio || 0) * 100).toFixed(1)}% · {ocrCoverage.sampled_frames} 帧 · {ocrCoverageName}</strong><p>覆盖至 {Number(ocrCoverage.covered_through_seconds || 0).toFixed(1)} / {Number(ocrCoverage.duration_seconds || 0).toFixed(1)} 秒；有效抽帧间隔 {Number(ocrCoverage.effective_interval_seconds || 0).toFixed(3)} 秒，帧数上限 {ocrCoverage.frame_limit || "—"}。{ocrCoverage.note || "时间轴覆盖不代表逐帧识别。"}</p></div>}{!ocrCoverage && item.report?.checks?.subtitle_bounds && !["skipped", "not_applicable"].includes(item.report.checks.subtitle_bounds) && <p className="muted small">旧审核报告未记录 OCR 时间覆盖，请重新预审获取覆盖证据。</p>}{issues.length > 0 && <div className="issue-list">{issues.map((issue: any, index: number) => <div className="issue-row" key={index}><Badge tone={severityTone(issue.severity)}>{issue.severity}</Badge><div><strong>{issue.type}{issue.timestamp_seconds !== null && issue.timestamp_seconds !== undefined ? ` · ${issue.timestamp_seconds}s` : ""}</strong><p>{issue.recommendation}</p>{issue.evidence && <code>{JSON.stringify(issue.evidence)}</code>}</div></div>)}</div>}{risks.length > 0 && <div className="risk-list"><h4>AI 风险证据（不等同合规结论）</h4>{risks.map((risk: any, index: number) => <div className="issue-row" key={index}><Badge tone={severityTone(risk.severity)}>{risk.category}</Badge><div><strong>{risk.evidence}</strong><p>{risk.reason}</p><p>{risk.action}</p></div></div>)}</div>}{item.ai_risk?.evidence_scope && <p className="muted small">证据范围：{item.ai_risk.evidence_scope}</p>}{item.error && Object.keys(item.error).length > 0 && <ErrorBox>{item.error.message}<br />{item.error.action}</ErrorBox>}<button className="text-button" onClick={() => setExpanded(!expanded)}>{expanded ? "收起证据" : "查看检查详情"}</button>{expanded && <Textarea readOnly value={JSON.stringify({ report: item.report, ai_risk: item.ai_risk }, null, 2)} rows={10} />}<div className="review-item-actions"><Button size="small" disabled={!item.report?.safe_transcode_candidate?.eligible || Boolean(busy)} onClick={() => onRepair(item)}><Wrench size={14} />安全转码并复审</Button>{item.decision !== "approved" && <><Button size="small" disabled={!Object.keys(item.report || {}).length || item.delivery?.stale || item.status === "reviewing" || Boolean(busy)} onClick={() => onDecide(item, "rejected")}><X size={14} />驳回</Button><Button size="small" variant="primary" disabled={!Object.keys(item.report || {}).length || item.delivery?.stale || item.status === "reviewing" || item.decision === "approved" || issues.some((issue: any) => issue.severity === "error") || Boolean(busy)} onClick={() => onDecide(item, "approved")}><Check size={14} />人工通过</Button></>}</div>{item.output_path && <p className="approved-path"><AlertTriangle size={14} />审核通过文件：{item.output_path}</p>}</Card>;
}
