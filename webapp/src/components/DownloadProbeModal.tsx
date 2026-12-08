import { Badge, Busy, Button, Empty, ErrorBox, Modal } from "@/components/ui";
import { jobStatusNames } from "@/lib/names";
import type { Job, Json, TopicItem } from "@/lib/types";

const activeJobStatuses = ["queued", "leased", "running", "retry_wait", "cancel_requested"];
const stageNames: Record<string, string> = {
  queued: "等待后台领取任务",
  leased: "后台已领取任务",
  running: "正在准备素材任务",
  retry_wait: "等待自动重试",
  cancel_requested: "正在取消任务",
  kimi_xiaohongshu_probe: "Kimi 正在探测素材与档位",
  kimi_xiaohongshu_probe_completed: "素材探测完成",
  kimi_xiaohongshu_download: "Kimi 正在下载所选素材",
  kimi_xiaohongshu_download_completed: "素材下载与文件校验完成",
  kimi_douyin_download: "Kimi 正在下载真实视频",
  kimi_douyin_download_completed: "视频下载与文件校验完成",
  succeeded: "处理完成",
  failed: "执行失败",
};

function DownloadResult({ job }: { job: Job }) {
  const result = job.result;
  if (job.error && Object.keys(job.error).length) return <ErrorBox>{job.error.message || job.error.code}{job.error.action ? <p>怎么改：{job.error.action}</p> : null}</ErrorBox>;
  if (job.status !== "succeeded" || result?.status !== "downloaded") return <Empty title="下载尚未完成" description="没有取得可核验的本地文件结果，请查看错误后重试。" />;
  const bytes = Number(result.bytes || result.download?.bytes || 0);
  const duration = result.duration_seconds ?? result.download?.duration_seconds;
  return <div className="topic-download-probe" role="status">
    <div className="button-row"><Badge tone="green">素材已下载并保存</Badge><strong>{result.download?.file_count ? `${result.download.file_count} 个真实文件` : "真实媒体文件"}</strong></div>
    <p>{result.local_path || result.download?.directory || "本地路径未返回"}</p>
    <small>{bytes ? `${(bytes / 1024 / 1024).toFixed(2)} MB（${bytes} 字节）` : "文件大小未返回"}{duration != null ? ` · ${duration} 秒` : ""}{result.download?.verification ? ` · 校验：${result.download.verification}` : ""}</small>
    <p className="topic-boundary">关闭弹窗后可在作品“查看下载信息”中打开所在文件夹或复制路径。</p>
  </div>;
}

export default function DownloadProbeModal({ item, jobs, busy, error = "", onChoose, onClose }: { item: TopicItem; jobs: Job[]; busy: boolean; error?: string; onChoose: (mode: string) => void; onClose: () => void }) {
  const job = jobs.find(candidate => ["research.probe", "research.analyze"].includes(candidate.kind) && (candidate as Json).aggregate_id === item.id);
  const download = job?.kind === "research.analyze" ? job : null;
  const running = job ? activeJobStatuses.includes(job.status) : !error;
  const isXhs = item.platform === "xiaohongshu";
  return <Modal open onOpenChange={open => { if (!open) onClose(); }} title={isXhs ? "下载小红书素材" : "下载抖音视频"} description={download ? "下载由持久后台任务执行；关闭页面不会取消任务。" : isXhs ? "先读取真实作品和档位，再由你选择下载方式；探测不会下载文件。" : "由 Kimi CLI 下载真实视频，并核验本地文件。"} wide>
    {error && <ErrorBox>{error}<p>任务未提交成功；关闭弹窗后可重试，已有素材不会删除。</p></ErrorBox>}
    {!job && !error ? <Busy label="正在提交真实素材任务…" /> : job && running ? <>
      <Busy label={download ? "正在下载并校验真实素材…" : "正在通过 Kimi CLI 读取真实素材与档位…"} />
      <p role="status"><strong>{jobStatusNames[job.status] || (job.status === "cancel_requested" ? "正在取消" : job.status)}</strong><br /><small>当前阶段：{stageNames[job.stage] || job.stage || "等待任务状态"}</small></p>
      <p className="topic-boundary">阶段来自持久任务记录；没有可核验的下载字节总量时不显示百分比。</p>
    </> : job && download ? <DownloadResult job={job} /> : job ? <>
      {job.error && Object.keys(job.error).length > 0 && <ErrorBox>{job.error.message || job.error.code}{job.error.action ? <p>怎么改：{job.error.action}</p> : null}</ErrorBox>}
      {job.result?.media_kind ? <div className="topic-download-probe">
        <div className="button-row"><Badge tone="green">{job.result.media_kind === "image_set" ? "图文素材" : "视频"}</Badge><strong>{job.result.title || item.title}</strong></div>
        {job.result.formats?.length ? <div className="topic-download-formats">{job.result.formats.map((format: Json) => <div key={format.id || format.label}><strong>{format.label || format.id}</strong><small>{[format.width && format.height ? `${format.width}×${format.height}` : "", format.filesize_human || "", format.note || ""].filter(Boolean).join(" · ")}</small></div>)}</div> : <Empty title="这是图文素材" description="没有视频档位；选择下载方式后会保存实际读取到的图片组。" />}
        <p className="topic-boundary">画质优先可能申请读取浏览器登录态；速度优先选择较低负载档位；兼容优先用于通用播放。只有点击以下按钮才会下载。</p>
        <div className="topic-download-modes"><Button disabled={busy} onClick={() => onChoose("quality")}>画质优先</Button><Button disabled={busy} onClick={() => onChoose("speed")}>速度优先</Button><Button variant="primary" disabled={busy} onClick={() => onChoose("compat")}>兼容优先</Button></div>
      </div> : !job.error && <Empty title="没有取得素材信息" description="请检查原链接和同步记录，不会创建下载任务。" />}
    </> : null}
  </Modal>;
}
