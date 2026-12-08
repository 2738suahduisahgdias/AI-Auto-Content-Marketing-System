import React from "react";
import {initializeContentDrafts} from "@/lib/contentDraft";
import ReactDOM from "react-dom/client";
import {BrowserRouter} from "react-router-dom";
import {AppProvider} from "@/AppContext";
import App from "@/App";
import "@/styles.css";
import "./migration/theme.css";
import "./design-system.css";
const legacyRoutes:Record<string,string>={home:'/',projects:'/tasks',studio:'/tasks',topics:'/topics/douyin',articles:'/articles',knowledge:'/knowledge',settings:'/settings',publish:'/publish',review:'/review',accounts:'/accounts',setup:'/setup'};
if(location.pathname==='/demo'||location.pathname.startsWith('/demo/')){
  const legacyRoute=location.hash?legacyRoutes[location.hash.slice(1)]:undefined;
  const pathname=legacyRoute||location.pathname.slice('/demo'.length)||'/';
  history.replaceState(null,'',pathname+location.search+location.hash);
}
async function start(){await fetch('/session-bootstrap',{credentials:'same-origin'});await initializeContentDrafts();ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><BrowserRouter><AppProvider><App migratedVideo/></AppProvider></BrowserRouter></React.StrictMode>)}
void start().catch(()=>{document.getElementById('root')!.textContent='本地服务未连接，请启动后台后刷新。'});
