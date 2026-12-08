import { useCallback, useEffect, useRef, useState } from "react";
import LocalFileButton from "./LocalFileButton";
import { api, errorText, jsonOptions } from "../lib/api";
import { isJobActive, jobError, waitForJob } from "../lib/backgroundJobs";
import type { Job } from "../lib/types";
import { Button, Card, Input, ErrorBox } from "./ui";

export default function WorkspaceTransfer() {
  const [destination, setDestination] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const controllers = useRef(new Set<AbortController>());

  const track = useCallback(async (initial: Job) => {
    const controller = new AbortController();
    controllers.current.add(controller);
    setBusy(true);
    setJob(initial);
    setError("");
    try {
      const final = await waitForJob(initial.id, setJob, controller.signal);
      if (final.status === "succeeded") {
        const result = final.result || {};
        setMessage(`${result.note} · ${result.path} · ${result.files} 个文件 · ${result.bytes} 字节`);
      } else {
        setError(jobError(final));
      }
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) setError(errorText(cause));
    } finally {
      controllers.current.delete(controller);
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const current = controllers.current;
    void api<{ jobs: Job[] }>("/api/v2/jobs").then(data => {
      const active = data.jobs.find(item => item.kind.startsWith("workspace.") && isJobActive(item));
      if (active) void track(active);
    }).catch(cause => setError(errorText(cause)));
    return () => { current.forEach(controller => controller.abort()); };
  }, [track]);

  async function run(action: "export" | "restore") {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await api<Job>(
        `/api/workspace/${action}`,
        jsonOptions("POST", { destination: destination.trim(), package: source.trim() }),
      );
      setMessage("任务已提交；完成前不会把临时目录作为可用工作区。可离开此卡，返回后会恢复进度。");
      await track(result);
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  }

  async function cancel() {
    if (!job) return;
    try {
      const updated = await api<Job>(`/api/v2/jobs/${job.id}/cancel`, jsonOptions("POST"));
      setJob(updated);
      setMessage("已请求取消；会在当前文件或数据库阶段边界停止，并清理临时目录，不覆盖现有数据。");
    } catch (cause) {
      setError(errorText(cause));
    }
  }

  async function retry() {
    if (!job) return;
    setBusy(true);
    try {
      const updated = await api<Job>(`/api/v2/jobs/${job.id}/retry`, jsonOptions("POST"));
      setMessage("已重新排队；仍只会写入新的目标目录。");
      await track(updated);
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  }

  async function switchWorkspace() {
    setBusy(true);
    setError("");
    try {
      const result = await api("/api/workspace/select", jsonOptions("POST", { path: source.trim() }));
      setMessage(result.note + " 请稍后刷新页面。");
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  const numericProgress = job && ["正在复制并校验文件", "正在校验迁移包文件"].some(prefix => job.stage.startsWith(prefix));
  return <Card>
    <h2>项目备份与换电脑</h2>
    <p>打包当前工作区的文章、视频项目、版本和素材，外置引用文件也会复制进迁移包。恢复只写入新目录，不覆盖当前系统。大文件处理期间请保持硬盘连接。</p>
    <p>新电脑需重新激活、登录平台和配置模型连接；迁移包保存在本地，不上传云端。取消在数据库或单个文件的处理边界生效，临时目录会清理。</p>
    <label>新的导出／恢复目录<Input value={destination} onChange={event => setDestination(event.target.value)} placeholder="/Volumes/EXTERNAL_USB/映序备份-新目录" disabled={busy} /></label>
    <LocalFileButton folder onSelect={path => setDestination(path.replace(/\/$/, "") + "/映序迁移-" + Date.now())} disabled={busy} />
    <Button disabled={busy || !destination.trim()} onClick={() => void run("export")}>导出完整工作区</Button>
    <details>
      <summary>从迁移包恢复</summary>
      <label>迁移包目录<Input value={source} onChange={event => setSource(event.target.value)} disabled={busy} /></label>
      <LocalFileButton folder onSelect={setSource} disabled={busy} />
      <Button disabled={busy || !source.trim() || !destination.trim()} onClick={() => void run("restore")}>校验并恢复到新目录</Button>
    </details>
    <details>
      <summary>切换到已有工作区</summary>
      <p>先导出并恢复到目标硬盘，再选择恢复后的目录。切换会重启服务；有任务运行时不可切换，原数据保留。</p>
      <Input aria-label="已有工作区目录" value={source} onChange={event => setSource(event.target.value)} disabled={busy} />
      <LocalFileButton folder onSelect={setSource} disabled={busy} />
      <Button disabled={busy || !source.trim()} onClick={() => void switchWorkspace()}>校验并切换工作区</Button>
    </details>
    {job && <section className="task-production-progress" aria-live="polite">
      <p role="status">{job.stage}{numericProgress ? ` · ${Math.round((job.progress || 0) * 100)}%` : ""}</p>
      <div className="button-row">
        {isJobActive(job) && <Button size="small" variant="danger" onClick={() => void cancel()}>取消迁移</Button>}
        {["failed", "cancelled"].includes(job.status) && <Button size="small" onClick={() => void retry()}>重试迁移</Button>}
      </div>
    </section>}
    {busy && !job && <p role="status">正在提交或切换工作区…</p>}
    {message && <p role="status">{message}</p>}
    {error && <ErrorBox>{error}</ErrorBox>}
  </Card>;
}
