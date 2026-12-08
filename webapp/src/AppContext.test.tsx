import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { AppProvider, useApp } from "./AppContext";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function ContextProbe() {
  const { resources, loadError, refresh } = useApp();
  const [draft, setDraft] = useState("");
  return <>
    <span>{resources ? "已加载" : "未加载"}</span>
    <span>{loadError}</span>
    <input aria-label="当前草稿" value={draft} onChange={event => setDraft(event.target.value)} />
    <button onClick={() => void refresh()}>重新读取</button>
  </>;
}

it("automatically reloads after a restart without remounting the current draft", async () => {
  vi.useFakeTimers();
  let offline = false;
  vi.stubGlobal("fetch", vi.fn(async () => offline
    ? new Response(JSON.stringify({ error: "服务暂不可用" }), { status: 500 })
    : new Response(JSON.stringify({ csrf_token: "session-token", ready: true }))));
  render(<AppProvider><ContextProbe /></AppProvider>);
  await act(() => vi.runAllTimersAsync());
  expect(screen.getByText("已加载")).toBeInTheDocument();
  offline = true;
  fireEvent.click(screen.getByRole("button", { name: "重新读取" }));
  await act(() => vi.runAllTimersAsync());
  expect(screen.getByText(/服务暂不可用/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("当前草稿"), { target: { value: "重启期间保留这段文字" } });
  offline = false;
  await act(() => vi.advanceTimersByTimeAsync(2000));
  await act(() => vi.runAllTimersAsync());
  expect(screen.queryByText(/服务暂不可用/)).not.toBeInTheDocument();
  expect(screen.getByLabelText("当前草稿")).toHaveValue("重启期间保留这段文字");
  expect(screen.getByText("已加载")).toBeInTheDocument();
});
