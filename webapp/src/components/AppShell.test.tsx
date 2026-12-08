import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

afterEach(cleanup);

vi.mock("@/AppContext", () => ({
  useApp: () => ({ resources: {}, loading: false, loadError: "", notice: null }),
}));

function renderShell(route = "/") {
  return render(<MemoryRouter initialEntries={[route]}><AppShell><div>页面内容</div></AppShell></MemoryRouter>);
}

describe("AppShell topic navigation", () => {
  it("reveals platform links only after expanding the topic center", async () => {
    const user = userEvent.setup();
    renderShell();
    const trigger = screen.getByRole("button", { name: "选题中心" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "行业热点" })).not.toBeInTheDocument();

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "行业热点" })).toHaveAttribute("href", "/topics/industry");
    expect(screen.getByRole("link", { name: "抖音选题" })).toHaveAttribute("href", "/topics/douyin");
    expect(screen.getByRole("link", { name: "微信选题" })).toHaveAttribute("href", "/topics/wechat");
    expect(screen.getByRole("link", { name: "小红书选题" })).toHaveAttribute("href", "/topics/xiaohongshu");

    await user.click(trigger);
    expect(screen.queryByRole("link", { name: "抖音选题" })).not.toBeInTheDocument();
  });

  it("opens the topic center on a platform page and marks its active link", () => {
    renderShell("/topics/douyin");
    expect(screen.getByRole("button", { name: "选题中心" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "抖音选题" })).toHaveClass("active");
  });
});

describe("AppShell material library navigation", () => {
  it("places the material library after topics with six category links", () => {
    renderShell();
    const nav = screen.getByRole("navigation", { name: "主导航" });
    const groups = nav.querySelectorAll(".nav-group");
    expect(groups[1]).toHaveTextContent("选题");
    expect(groups[2]).toHaveTextContent("素材库");
    expect(groups[3]).toHaveTextContent("生产");
    expect(screen.getByRole("link", { name: "导演" })).toHaveAttribute("href", "/library/director");
    expect(screen.getByRole("link", { name: "视觉风格" })).toHaveAttribute("href", "/library/styles");
    expect(screen.getByRole("link", { name: "动效白模" })).toHaveAttribute("href", "/library/motion");
    expect(screen.getByRole("link", { name: "运镜光影" })).toHaveAttribute("href", "/library/camera-light");
    expect(screen.getByRole("link", { name: "个人指纹" })).toHaveAttribute("href", "/library/identity");
    expect(screen.getByRole("link", { name: "工程模板" })).toHaveAttribute("href", "/library/engineering");
  });
});

describe("AppShell retired analytics navigation", () => {
 it("removes analytics while retaining topic and publishing access", () => {
  renderShell("/accounts/douyin");
  expect(screen.queryByRole("button",{name:"账号日报"})).not.toBeInTheDocument();
  expect(screen.queryByRole("link",{name:"日报总览"})).not.toBeInTheDocument();
  expect(screen.getByRole("button",{name:"选题中心"})).toBeInTheDocument();
  expect(screen.getAllByRole("link",{name:"发布中心"}).length).toBeGreaterThan(0);
 });
});

function QueryNavigation() {
  const navigate = useNavigate();
  return <button onClick={() => navigate("/publish?kind=article")}>文章发布</button>;
}

describe("AppShell scroll restoration", () => {
  it("resets scroll after pathname navigation", async () => {
    const user = userEvent.setup();
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    renderShell();

    await user.click(screen.getByRole("link", { name: "文章任务" }));

    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });

  it("resets scroll after publish type query navigation", async () => {
    const user = userEvent.setup();
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    render(<MemoryRouter initialEntries={["/publish?kind=video"]}><AppShell><QueryNavigation /></AppShell></MemoryRouter>);

    await user.click(screen.getByRole("button", { name: "文章发布" }));

    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });
});
