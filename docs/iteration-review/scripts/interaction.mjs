const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

const special = {
  'P10-04-C01-F01': [
    ['内置画风卡', 'select', '点击内置画风卡预览，再点击“使用这个画风”。'],
    ['＋ 创建我的风格', 'button', '打开创建风格弹窗，填写名称、画面材质、配色、字体和运动要求。'],
    ['导入风格 ZIP', 'upload', '选择含 style.json 和 references/ 图片的 ZIP，Kimi 逐张读取后生成风格。'],
    ['上传参考图片', 'upload', '选择当前项目的一张真实参考图并上传，原图保存到项目。'],
    ['Kimi 分析参考图', 'button', '调用 Kimi CLI 逐张读取参考图，返回可编辑的视觉、写作、配色、字体和运动建议。'],
    ['保存并使用风格', 'button', '把当前编辑后的风格字段保存为当前项目风格，并汇入分镜与 Remotion 提示。'],
  ],
  'P10-04-C01-F02': [
    ['AI 生成分镜方案', 'button', '按文案、画风和真实词级时间码生成候选，不覆盖当前分镜。'],
    ['采用这套分镜', 'button', '采用候选并保留当前分镜历史。'],
    ['保留当前分镜', 'button', '放弃候选，不改变当前分镜。'],
  ],
  'P10-04-C01-F03': [
    ['逐镜编辑', 'button', '打开当前镜头详情，在弹窗中编辑和生成单镜。'],
    ['AI 写代码并生成新版本', 'button', '在逐镜编辑弹窗中调用 Kimi 写 TSX 并由 Remotion 渲染当前镜。'],
    ['选择用于批量生成', 'select', '勾选需要批量制作的镜头，只改变批量选择。'],
    ['AI 生成选中的 X 镜', 'button', '批量生成所有勾选镜头，逐个保存真实 MP4 版本。'],
    ['AI 生成全部待制作镜头', 'button', '生成没有当前画面或标记需重新制作的全部镜头。'],
  ],
  'P10-04-C01-F04': [
    ['＋ 手工新增分镜', 'button', '立即追加一个可编辑空镜头。'],
    ['删除分镜', 'button', '打开删除确认弹窗，此时还不修改分镜。'],
    ['确认删除分镜', 'button', '确认后移除分镜；素材和生成文件仍保留。'],
  ],
  'P10-04-C02-F05': [
    ['上移', 'button', '把当前镜头前移一位。'],
    ['下移', 'button', '把当前镜头后移一位。'],
    ['拆分本镜', 'button', '把当前镜头拆为两个可编辑镜头。'],
    ['与下一镜合并', 'button', '把当前镜头与下一镜合并。'],
    ['锁定本镜', 'select', '锁定后，AI 重新规划时保留本镜素材。'],
    ['AI 写代码并生成新版本', 'button', '在弹窗中生成当前镜的 Remotion 新版本。'],
    ['确认本镜真实画面', 'button', '确认当前镜已经具有真实 MP4 画面。'],
    ['删除分镜', 'button', '回到分镜卡执行删除并确认，不在弹窗直接删除。'],
  ],
  'P10-04-C03-F01': [
    ['生成连续样片', 'button', '所有单镜确认后，生成一次不超过 10 秒的连续样片。'],
  ],
};

function kindOf(row) {
  const value = row.interaction.control;
  if (/只读/.test(value)) return 'readonly';
  if (/禁用/.test(value)) return 'disabled';
  if (/上传|文件选择/.test(value)) return 'upload';
  if (/输入|文本|数值/.test(value)) return 'input';
  if (/选择|开关|切换|复选|下拉/.test(value)) return 'select';
  return 'button';
}

function components(row) {
  const custom = special[row.id];
  if (custom) return custom.map(([label, kind, action]) => ({ label, kind, action }));
  return row.element.split(/、|／/).map((label, index) => ({
    label: label.trim(),
    kind: kindOf(row),
    action: index === 0 ? row.interaction.action : `对“${label.trim()}”执行本组操作；具体结果和限制见本组件说明。`,
  }));
}

function renderComponent(component) {
  const common = `id="component-${escape(component.id)}" data-component-id="${escape(component.id)}"`;
  const label = escape(component.label);
  if (component.kind === 'readonly') return `<span class="control-component doc-readonly"><span>${label}</span><code>${escape(component.id)}</code></span>`;
  if (component.kind === 'input') return `<span class="control-component"><input class="doc-input" ${common} type="text" placeholder="${label}" aria-label="${label}"><code>${escape(component.id)}</code></span>`;
  if (component.kind === 'select') return `<span class="control-component"><select class="doc-select" ${common} aria-label="${label}"><option>${label}</option></select><code>${escape(component.id)}</code></span>`;
  return `<span class="control-component"><button type="button" class="doc-control ${component.kind === 'disabled' ? 'is-disabled' : ''}" ${common}>${label}</button><code>${escape(component.id)}</code></span>`;
}

function renderManuscriptCreationCard(card, details) {
  const entries = [
    {
      id: 'P10-01-C01-F01-01', label: '正式文案输入框', kind: 'input',
      action: '直接输入或粘贴完整文案，不需要叙事方向，也不调用模型。',
      precondition: '进入下一步时正式文案必填；手写路径的叙事方向可留空。',
      result: '保存为正式文案，可与 AI 生成方式二选一。',
    },
    {
      id: 'P10-01-C01-F02-M01-01', label: '叙事方向输入框', kind: 'input',
      action: '填写想对谁说、希望观众感受到什么，以及内容重点。',
      precondition: '只有使用 AI 生成时必填；手写完整文案时可留空。',
      result: '作为 AI 生成完整候选文案的依据。',
    },
    {
      id: 'P10-01-C01-F02-M02-01', label: '根据叙事方向生成候选文案', kind: 'button',
      action: '调用当前配置的文本生成 Agent，按叙事方向生成完整候选文案。',
      precondition: '叙事方向已填写；当前 Agent 已配置可用模型。',
      result: '返回候选文案，只有采用后才替换正式文案。',
    },
    {
      id: 'P10-01-C01-F02-M02-02', label: '模型与 Agent 配置', kind: 'link',
      action: '跳转到 Agent 配置页，检查或修改 Kimi CLI、Codex CLI 或其他兼容模型。',
      precondition: '无额外限制；配置修改需要在配置页单独保存并测试。',
      result: '只打开配置页面，不生成文案。',
    },
  ];
  for (const entry of entries) {
    details[entry.id] = {
      ...entry,
      pageId: 'original-manuscript', pageTitle: '原创-文案创作', cardId: card.id, cardTitle: card.title,
      functionId: entry.id.split('-M')[0], status: '已接入；本次只检查结构与跳转，不生成文案。',
      technology: entry.kind === 'link' ? 'React Router → Agent 配置' : 'POST `/yingxu-script-candidate` → 配置的文本 Agent；候选采用前不覆盖正式文案',
    };
  }
  return {
    count: entries.length,
    html: `<details class="card-detail control-card" data-card-id="${card.id}" open><summary><span>${card.id}</span>${card.title}<small>2 个功能</small></summary>
      <section class="function-block" data-function-id="P10-01-C01-F01"><h3><code>P10-01-C01-F01</code>人工输入文案 <small>可手写完整文案</small></h3><label class="doc-field">正式文案<textarea id="component-P10-01-C01-F01-01" data-component-id="P10-01-C01-F01-01" placeholder="在这里输入或粘贴完整文案"></textarea></label><code>P10-01-C01-F01-01</code></section>
      <section class="function-block" data-function-id="P10-01-C01-F02"><h3><code>P10-01-C01-F02</code>AI 生成文案 <small>根据叙事方向生成完整候选文案</small></h3>
        <div class="module-block" data-module-id="P10-01-C01-F02-M01"><h4><code>P10-01-C01-F02-M01</code>叙事方向 <small>AI 生成时必填</small></h4><label class="doc-field">叙事方向<textarea id="component-P10-01-C01-F02-M01-01" data-component-id="P10-01-C01-F02-M01-01" placeholder="想对谁说？希望观众感受到什么？"></textarea></label><code>P10-01-C01-F02-M01-01</code></div>
        <div class="module-block" data-module-id="P10-01-C01-F02-M02"><h4><code>P10-01-C01-F02-M02</code>AI 生成功能 <small>使用当前配置的文本模型</small></h4><div class="control-components"><span class="control-component"><button type="button" class="doc-control" id="component-P10-01-C01-F02-M02-01" data-component-id="P10-01-C01-F02-M02-01">根据叙事方向生成候选文案</button><code>P10-01-C01-F02-M02-01</code></span><span class="control-component"><a class="doc-control" id="component-P10-01-C01-F02-M02-02" data-component-id="P10-01-C01-F02-M02-02" data-navigation href="#page=settings-agents">模型与 Agent 配置 ↗</a><code>P10-01-C01-F02-M02-02</code></span></div><p class="sub">默认 Kimi CLI，也可配置 Codex CLI 或其他兼容模型。</p></div>
      </section>
    </details>`,
  };
}

function renderVideoParametersCard(card, details) {
  const entries = [
    ['P10-01-C02-F01-01', '抖音', 'select', '勾选抖音作为目标平台，可多选。'],
    ['P10-01-C02-F01-02', 'B站', 'select', '勾选 B站作为目标平台，可多选。'],
    ['P10-01-C02-F01-03', '视频号', 'select', '勾选视频号作为目标平台，可多选。'],
    ['P10-01-C02-F01-04', '小红书', 'select', '勾选小红书作为目标平台，可多选。'],
    ['P10-01-C02-F02-01', '横屏 16:9 · 1920×1080', 'select', '选择横屏画幅。'],
    ['P10-01-C02-F02-02', '竖屏 9:16 · 1080×1920', 'select', '选择竖屏画幅。'],
    ['P10-01-C02-F02-03', '其他画幅', 'select', '选择其他画幅后填写自定义宽高。'],
    ['P10-01-C02-F02-04', '自定义宽度（px）', 'input', '输入大于 0 的自定义宽度。'],
    ['P10-01-C02-F02-05', '自定义高度（px）', 'input', '输入大于 0 的自定义高度。'],
  ];
  for (const [id, label, kind, action] of entries) {
    details[id] = {
      id, label, kind, action,
      pageId: 'original-manuscript', pageTitle: '原创-文案创作', cardId: card.id, cardTitle: card.title,
      functionId: id.split('-0')[0], precondition: '目标平台至少一项；画幅必选；选择其他画幅时自定义宽高均大于 0。',
      result: '写入当前项目的 target_platforms 和 aspect，供后续 Remotion 输出尺寸使用。',
      status: '已接入；本次只检查选项，不创建项目。', technology: '前端校验 → `source_json.target_platforms/aspect`',
    };
  }
  const control = (id, label, type) => `<label class="doc-option"><input id="component-${id}" data-component-id="${id}" type="${type}" ${type === 'radio' ? 'name="doc-aspect"' : ''}>${label}<code>${id}</code></label>`;
  return {
    count: entries.length,
    html: `<details class="card-detail control-card" data-card-id="${card.id}" open><summary><span>${card.id}</span>${card.title}<small>2 个功能</small></summary>
      <section class="function-block"><h3><code>P10-01-C02-F01</code>目标平台 <small>至少选择一项，可多选</small></h3><div class="control-components">${entries.slice(0, 4).map(([id, label]) => control(id, label, 'checkbox')).join('')}</div></section>
      <section class="function-block"><h3><code>P10-01-C02-F02</code>画幅与自定义宽高 <small>画幅必选；自定义宽高均大于 0</small></h3><div class="control-components">${entries.slice(4, 7).map(([id, label]) => control(id, label, 'radio')).join('')}</div><div class="control-components">${entries.slice(7).map(([id, label]) => `<label class="doc-option">${label}<input class="doc-input" id="component-${id}" data-component-id="${id}" type="number" min="1" placeholder="大于 0"><code>${id}</code></label>`).join('')}</div></section>
    </details>`,
  };
}

export function renderInteractionCards(page) {
  const details = {};
  let count = 0;
  const cards = page.cards.map(card => {
    if (card.id === 'P10-01-C01') {
      const custom = renderManuscriptCreationCard(card, details);
      count += custom.count;
      return custom.html;
    }
    if (card.id === 'P10-01-C02') {
      const custom = renderVideoParametersCard(card, details);
      count += custom.count;
      return custom.html;
    }
    const rows = card.rows.map(row => {
      const atomic = components(row).map((component, index) => {
        const id = `${row.id}-${String(index + 1).padStart(2, '0')}`;
        const detail = {
          id,
          pageId: page.id,
          pageTitle: page.title,
          cardId: card.id,
          cardTitle: card.title,
          functionId: row.id,
          label: component.label,
          kind: component.kind,
          action: component.action,
          precondition: row.interaction.precondition,
          result: row.interaction.result,
          status: row.interaction.status,
          technology: row.technology,
        };
        details[id] = detail;
        if (component.kind !== 'readonly') count += 1;
        return { ...component, id };
      });
      return `<section class="control-group" data-function-id="${escape(row.id)}"><h4><code>${escape(row.id)}</code> ${escape(row.element)}</h4><div class="control-components">${atomic.map(renderComponent).join('')}</div></section>`;
    }).join('');
    return `<details class="card-detail control-card" data-card-id="${escape(card.id)}" open><summary><span>${escape(card.id)}</span>${escape(card.title)}<small>${card.rows.length} 项</small></summary>${rows}</details>`;
  }).join('');
  return { html: cards, details, count };
}
