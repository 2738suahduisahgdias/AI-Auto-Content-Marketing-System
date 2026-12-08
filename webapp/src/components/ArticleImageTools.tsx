import {useContentDraft} from "../lib/contentDraft";
import {useEffect,useRef,useState} from 'react';
import {api,errorText,jsonOptions} from '../lib/api';
import {jobStatusNames} from '../lib/names';
import type {Json} from '../lib/types';
import {Button,ErrorBox} from './ui';
type Candidate={title:string;preview_url:string;source_url:string;author:string;license:string};
const imageStages:Record<string,string>={
 queued:'等待后台领取生图任务',leased:'后台已领取生图任务',running:'正在准备生图任务',retry_wait:'等待自动重试',cancel_requested:'正在取消生图任务',
 image_generate:'正在生成原创 SVG 矢量插画',kimi_cli:'Kimi CLI 正在生成原创 SVG 矢量插画',codex_cli:'Codex 正在生成原创 SVG 矢量插画',model_api:'模型服务正在生成原创 SVG 矢量插画',kimi_image_render:'正在把 SVG 渲染为 PNG',succeeded:'图片生成与本地保存完成',failed:'图片生成失败',
};
export default function ArticleImageTools({method,prompt,onSelect,disabled,draftKey="image-tools"}:{draftKey?:string;method:string;prompt:string;onSelect:(id:string)=>void;disabled:boolean}){
 const [results,setResults,searchSaveError]=useContentDraft<Candidate[]>(`images:${draftKey}:${prompt}:search`,[]);
 const [job,setJob,jobSaveError]=useContentDraft(`images:${draftKey}:${prompt}:job`,'');
 const [currentJob,setCurrentJob]=useState<Json|null>(null);
 const [operation,setOperation]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const busy=operation!==''||!!job;
 const callback=useRef(onSelect);
 const tick=async(isActive:()=>boolean=()=>true)=>{if(!job)return;try{const r=await api(`/api/v2/jobs/${encodeURIComponent(job)}`);if(!isActive())return;setCurrentJob(r);setError('');if(r.status==='succeeded'){if(r.result?.asset_id){callback.current(r.result.asset_id);setNotice('图片已保存到本地素材库，采用位置已自动保存本机草稿。')}else setError('生图任务未返回图片资产');setJob('');setCurrentJob(null);setOperation('')}else if(['failed','cancelled','unknown_remote'].includes(r.status)){setError(r.error?.message||'生图未完成');setJob('');setCurrentJob(null);setOperation('')}}catch(e){if(isActive())setError(`暂时无法读取任务状态：${errorText(e)}。后台任务仍保留，可刷新状态或等待自动重试。`)}};
 const tickRef=useRef(tick);
 useEffect(()=>{callback.current=onSelect;tickRef.current=tick;});
 useEffect(()=>{if(!job)return;let active=true;const guardedTick=async()=>{await tickRef.current(()=>active)};void guardedTick();const timer=window.setInterval(()=>void guardedTick(),2500);return()=>{active=false;clearInterval(timer)}},[job]);
 async function search(){if(busy)return;setOperation('search');setError('');setNotice('');try{const r=await api('/api/articles/images/search',jsonOptions('POST',{query:prompt}));setResults(r.items);setNotice(r.items.length?`Wikimedia Commons 返回 ${r.items.length} 张可核查来源的图片。`:'没有找到图片，试试更具体的关键词或英文关键词。')}catch(e){setError(errorText(e))}finally{setOperation('')}}
 async function adopt(item:Candidate){if(busy)return;setOperation('adopt');setError('');try{const r=await api('/api/articles/images/adopt',jsonOptions('POST',{title:item.title}));callback.current(r.asset_id);setNotice('图片及来源已保存，采用位置已自动保存本机草稿。')}catch(e){setError(errorText(e))}finally{setOperation('')}}
 async function generate(){if(busy||job)return;setOperation('submit');setError('');try{const r=await api('/api/articles/images/generate',jsonOptions('POST',{prompt}));setCurrentJob(r);setJob(r.id);setOperation('job');setNotice('生图任务已持久保存。离开页面不取消任务，结果会保存在本地素材库。')}catch(e){setError(errorText(e));setOperation('')}}
 if(method==='使用自己的图片')return null;
 const statusText=job?(currentJob?.id===job?`${jobStatusNames[currentJob.status]||currentJob.status} · ${imageStages[currentJob.stage]||currentJob.stage||'等待任务状态'}`:'正在恢复持久生图任务状态…'):'';
 return <div>{(error||searchSaveError||jobSaveError)&&<ErrorBox>{error||searchSaveError||jobSaveError}</ErrorBox>}{method==='搜索现成图片'?<><Button disabled={disabled||busy||!prompt.trim()} onClick={()=>void search()}>{operation==='search'?'正在搜索 Wikimedia Commons…':'搜索图片'}</Button><p>搜索 Wikimedia Commons，展示作者和许可信息；采用后记录原始来源。</p><div className="article-image-results">{results.map(r=><div key={r.title}><img src={r.preview_url} alt={r.title} referrerPolicy="no-referrer"/><p>{r.title}</p><small>{r.author||'未提供作者'} · {r.license||'未提供许可信息'}</small><a href={r.source_url} target="_blank" rel="noreferrer">查看来源</a><Button disabled={disabled||busy} onClick={()=>void adopt(r)}>{operation==='adopt'?'正在下载并保存图片及来源…':'下载并采用'}</Button></div>)}</div></>:<><div className="button-row"><Button disabled={disabled||busy||!!job||!prompt.trim()} onClick={()=>void generate()}>{operation==='submit'?'正在提交生图任务…':job?'生图任务执行中…':'生成图片'}</Button>{job&&<Button disabled={operation==='refresh'} onClick={()=>{setOperation('refresh');void tick().finally(()=>setOperation('job'))}}>刷新任务状态</Button>}</div>{statusText&&<p role="status">{statusText}</p>}<p>将上方提示词交给已配置的文章插画 Agent 生成原创 SVG 矢量插画，再由客户端本地渲染为 PNG。一次生成一张，失败不自动重复扣费重试；没有可核验的工作量比例时不显示百分比。</p></>}<p role="status">{notice}</p></div>
}
