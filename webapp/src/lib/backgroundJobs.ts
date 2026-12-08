import { api } from "./api";
import type { Job } from "./types";

export const activeJobStatuses = ["queued", "leased", "running", "retry_wait", "cancel_requested"];

export function isJobActive(job?: Job | null) {
  return Boolean(job && activeJobStatuses.includes(job.status));
}

export function waitForJob(
  id: string,
  onUpdate: (job: Job) => void,
  signal?: AbortSignal,
  intervalMs = 1000,
): Promise<Job> {
  return new Promise((resolve, reject) => {
    let timer = 0;
    const stop = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      stop();
      reject(new DOMException("页面已离开", "AbortError"));
    };
    const poll = async () => {
      try {
        const job = await api<Job>(`/api/v2/jobs/${id}`, { signal });
        onUpdate(job);
        if (!isJobActive(job)) {
          stop();
          resolve(job);
          return;
        }
        timer = window.setTimeout(() => { void poll(); }, intervalMs);
      } catch (error) {
        stop();
        reject(error);
      }
    };
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    else void poll();
  });
}

export function jobError(job: Job) {
  return job.error?.message || (job.status === "cancelled" ? "任务已取消，未保存新的业务结果" : "后台任务未完成");
}
