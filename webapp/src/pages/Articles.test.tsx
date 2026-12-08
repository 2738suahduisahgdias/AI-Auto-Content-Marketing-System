import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, expect, it, vi, afterEach } from "vitest";
import Articles from "./Articles";

const revision = (id: string, kind: string, text = "正文") => ({ id, kind, payload: { text, markdown_asset_id: undefined as string | undefined, html_asset_id: undefined as string | undefined } });
const makeItem = (index: number) => ({
  id: `article-${index}`, state: index === 0 ? "exported" : "draft", version: 1,
  campaign: { title: `文章 ${index}`, brief: { text: "真实需求" } },
  active_revisions: index === 0 ? { outline: "outline-0", draft: "draft-0", export: "export-0" } : { draft: `draft-${index}` },
  revisions: index === 0 ? [revision("outline-0", "outline", "一、第一段\n\n二、第二段"), revision("draft-0", "draft", "完整正文"), revision("export-0", "export", "", )] : [revision(`draft-${index}`, "draft")],
  publications: [], manifest: { hash: "hash" },
});
const items = Array.from({ length: 12 }, (_, index) => makeItem(index));
items[0].revisions[2].payload = { text: "", markdown_asset_id: "markdown-1", html_asset_id: "html-1" };

const articleJobs = vi.hoisted(() => ({ items: [] as any[] }));
vi.mock("@/AppContext", () => ({
  useApp: () => ({
    resources: { articles: { items, jobs: articleJobs.items }, core: { tasks: [] } },
    refresh: vi.fn(), run: vi.fn(), notify: vi.fn(),
  }),
}));

afterEach(()=>{cleanup();articleJobs.items.length=0;vi.restoreAllMocks()});
const renderArticles=(path="/articles/article-0")=>render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/articles/:id?" element={<Articles/>}/></Routes></MemoryRouter>);
describe("Articles delivery and pagination", () => {
  it("keeps real exports in delivery and paginates the task list", () => {
    const { container } = renderArticles();
    fireEvent.click(screen.getByRole("button", { name: "排版交付" }));
    expect(screen.getByText("交付文档")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "下载 Markdown" })).toHaveAttribute("href", "/api/v2/assets/markdown-1/content?download=1");
    expect(screen.getByRole("link", { name: "下载 HTML" })).toHaveAttribute("href", "/api/v2/assets/html-1/content?download=1");
    fireEvent.click(screen.getByRole("button", { name: "写文案" }));
    expect(container.querySelector(".article-outline-editor")).toHaveValue("一、第一段\n\n二、第二段");
    expect(container.querySelector(".article-outline-editor")).toHaveClass("textarea");
    expect(container.querySelector(".article-draft-editor")).toHaveClass("textarea");
    expect(screen.getByText("5 交付文档")).toHaveAttribute("aria-current", "step");
    expect(screen.queryByRole("button", { name: "记录真实发布" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "← 返回文章列表" }));
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    expect(screen.getByText("2 / 2 页")).toBeInTheDocument();
    expect(screen.getByText("文章 11")).toBeInTheDocument();
  });
});

it("restores automatic drafts after refresh without forcing a save confirmation",()=>{
 const first=renderArticles('/articles/article-1');
 fireEvent.change(first.container.querySelector('.article-draft-editor')!,{target:{value:'自动保存正文'}});
 first.unmount();
 const second=renderArticles('/articles/article-1');
 expect(second.container.querySelector('.article-draft-editor')).toHaveValue('自动保存正文');
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(false);
 fireEvent.click(screen.getByRole('button',{name:'← 返回文章列表'}));
 expect(confirm).not.toHaveBeenCalled();
 fireEvent.change(screen.getByRole('textbox',{name:'搜索文章'}),{target:{value:'文章 11'}});
 expect(screen.getByText('文章 11')).toBeInTheDocument();
 expect(screen.queryByText('文章 0')).not.toBeInTheDocument();
});

it("does not block sidebar links or refresh after automatic draft save",()=>{
 const view=renderArticles('/articles/article-1');
 fireEvent.change(view.container.querySelector('.article-draft-editor')!,{target:{value:'已自动保存的改动'}});
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(false);
 const unload=new Event('beforeunload',{cancelable:true});window.dispatchEvent(unload);
 expect(unload.defaultPrevented).toBe(false);
 fireEvent.click(screen.getByRole('link',{name:'从选题中心选择主题'}));
 expect(confirm).not.toHaveBeenCalled();
});

it("offers one formal save action instead of duplicate body save buttons",()=>{
 renderArticles('/articles/article-1');
 expect(screen.getAllByRole('button',{name:'保存正式版本'})).toHaveLength(1);
 expect(screen.queryByRole('button',{name:'保存正文'})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'保存大纲'})).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'确认大纲，用于生成正文'})).toBeInTheDocument();
});

it("shows persisted article stages and real revision results without fixed percentages",()=>{
 articleJobs.items.push(
  {id:'draft-job',kind:'article.draft',aggregate_id:'article-1',status:'running',stage:'model_generate',progress:0.15,created_at:'today',result:null},
  {id:'outline-job',kind:'article.outline',aggregate_id:'article-1',status:'succeeded',stage:'succeeded',created_at:'today',result:{revision_id:'outline-real',active:true}},
 );
 renderArticles('/articles/article-1');
 expect(screen.getByText('当前阶段：文案 Agent 正在生成内容')).toBeInTheDocument();
 expect(screen.getByText('已保存新大纲版本 outline-real')).toBeInTheDocument();
 expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});
