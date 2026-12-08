function remapCard(source, newId, newTitle) {
  return {
    id: newId,
    title: newTitle,
    rows: source.rows.map((row, index) => ({ ...row, id: `${newId}-F${String(index + 1).padStart(2, '0')}` })),
  };
}

function manuscriptCards(source) {
  const writing = source.cards.find(card => card.id === 'P10-C02');
  const candidate = source.cards.find(card => card.id === 'P10-C03');
  const shared = writing.rows[0];
  return [
    {
      id: 'P10-01-C01',
      title: '文案创作',
      rows: [
        {
          ...shared,
          id: 'P10-01-C01-F01',
          element: '人工输入文案',
          interaction: {
            control: '多行文本输入框',
            action: '直接输入或粘贴完整文案，不需要叙事方向，也不调用模型。',
            precondition: '进入下一步时正式文案必填；手写路径的叙事方向可留空。',
            result: '内容保存为正式文案，可与 AI 生成方式二选一。',
            status: '已接入；本次未重新执行保存。',
          },
        },
        {
          ...candidate.rows[0],
          id: 'P10-01-C01-F02',
          element: 'AI 生成文案',
          interaction: {
            control: 'AI 生成功能组',
            action: '先填写叙事方向，再调用配置的模型生成完整候选文案。',
            precondition: 'AI 生成时叙事方向必填；模型可在 Agent 配置中选择 Kimi CLI、Codex CLI 或其他兼容模型。',
            result: '返回候选文案，只有采用后才替换正式文案。',
            status: '已接入；可跳转 Agent 配置检查实际模型。',
          },
        },
      ],
    },
    {
      id: 'P10-01-C02',
      title: '视频参数',
      rows: [
        { ...writing.rows[1], id: 'P10-01-C02-F01', element: '目标平台' },
        { ...writing.rows[1], id: 'P10-01-C02-F02', element: '画幅与自定义宽高' },
      ],
    },
    {
      id: 'P10-01-C03',
      title: 'AI 文案候选区',
      rows: [
        { ...candidate.rows[0], id: 'P10-01-C03-F01', element: '编辑候选文案' },
        { ...candidate.rows[0], id: 'P10-01-C03-F02', element: '采用为正式文案' },
        { ...candidate.rows[0], id: 'P10-01-C03-F03', element: '保留当前文案' },
      ],
    },
    {
      id: 'P10-01-C04',
      title: '进入下一步',
      rows: [{ ...writing.rows[2], id: 'P10-01-C04-F01', element: '确认方案，进入视频生成' }],
    },
  ];
}

function stagePage(source, definition) {
  const cards = definition.cards || manuscriptCards(source);
  return {
    ...source,
    id: definition.id,
    order: definition.order,
    title: definition.title,
    stage: definition.stage,
    route: `/projects/original/:id · ${definition.label}`,
    purpose: definition.purpose,
    screenshot: definition.stage === 1 ? 'evidence/manuscript-creation-card.png' : source.screenshot,
    overview: cards.map((card, index) => ({ order: index + 1, cardId: card.id, card: card.title, task: card.rows[0].interaction.result })),
    cards,
  };
}

export function originalWorkflowPages(source) {
  return [
    stagePage(source, {
      id: 'original-manuscript', order: '10-01', stage: 1, label: '01 文案创作',
      title: '原创-文案创作', purpose: '人工输入完整文案，或用叙事方向生成候选文案，再确定视频参数并进入旁白。',
    }),
    stagePage(source, {
      id: 'original-narration', order: '10-02', stage: 2, label: '02 旁白与时长',
      title: '原创-旁白与时长', purpose: '上传真人旁白，生成并检查真实词级时间码，为分镜和字幕提供时间依据。',
      cards: [remapCard(source.cards.find(card => card.id === 'P10-C04'), 'P10-02-C01', '旁白与时长卡')],
    }),
    stagePage(source, {
      id: 'original-music', order: '10-03', stage: 3, label: '03 确定音乐',
      title: '原创-确定音乐', purpose: '选择、生成和适配音乐，并在继续画面前人工确认声音效果。',
      cards: [remapCard(source.cards.find(card => card.id === 'P10-C07'), 'P10-03-C01', '音乐卡'), remapCard(source.cards.find(card => card.id === 'P10-C08'), 'P10-03-C02', '音乐库卡')],
    }),
    stagePage(source, {
      id: 'original-production', order: '10-04', stage: 4, label: '04 生产画面',
      title: '原创-生产画面', purpose: '确定画风、编辑分镜、生成单镜并验收连续样片。',
      cards: [remapCard(source.cards.find(card => card.id === 'P10-C05'), 'P10-04-C01', '画风、分镜与代码制作卡'), remapCard(source.cards.find(card => card.id === 'P10-C06'), 'P10-04-C02', '镜头详情弹窗'), remapCard(source.cards.find(card => card.id === 'P10-C09'), 'P10-04-C03', '样片卡')],
    }),
    stagePage(source, {
      id: 'original-final', order: '10-05', stage: 5, label: '05 合成验收',
      title: '原创-合成验收', purpose: '检查时间线，生成、预览并人工验收完整成片，再下载或送审核。',
      cards: [remapCard(source.cards.find(card => card.id === 'P10-C10'), 'P10-05-C01', '合成验收卡')],
    }),
  ];
}
