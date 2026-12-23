import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ideaLead, ideaLeadNote, ideaTitle } from '../src/idea-text.mjs';

test('单行灵感没有摘要时，卡片改用当前追问', () => {
  const idea = {
    body: '试试把这篇的采样策略用在小样本分类',
    excerpt: 'We study small sample estimation for time series.',
    discussion: [{ question: '你想先借用这篇工作的哪一部分？', answer: null }],
  };
  assert.equal(ideaLead(idea), 'We study small sample estimation for time series.');
  assert.equal(ideaLeadNote(idea), '');
});

test('只有一句判断且尚未对话时给出下一步提示', () => {
  const idea = { body: '分层抽样和简单随机抽样在类别不平衡时的方差差异', discussion: [] };
  assert.equal(ideaTitle(idea), idea.body);
  assert.equal(ideaLead(idea), '');
  assert.match(ideaLeadNote(idea), /还没有开始对话/);
});

test('已有回答摘要时继续使用原有预览', () => {
  const idea = {
    body: 'Koopman 算子的谱收敛性质在时间序列预测里是否可验证？',
    discussion: [{
      question: '你希望把验证重点放在哪一项？',
      answer: { note: '先看有限维近似的误差界，再讨论收敛速度。' },
    }],
  };
  assert.equal(ideaLead(idea), '先看有限维近似的误差界，再讨论收敛速度。');
});
