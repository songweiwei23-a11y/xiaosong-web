"use client";

import { useState } from "react";
import {
  BarChart3, Bookmark, Calendar, Camera, CheckCircle, ClipboardList, Crown, FileText, Film, Lightbulb,
  MessageSquare, RefreshCw, Sparkles, Target, Users, Zap,
} from "lucide-react";
import { CREATION_FLOW } from "@/lib/creation-chain";
import {
  Button, Card, CardHeader, CarriedCard, Chip, CheckBox, DimensionCard, DocCard, EmptyPanel, FailedPanel, FormCard,
  FormSection, GenerateFooter, GeneratingPanel, IconAction, IconTile, MaterialCard, Meter, PickCard, PlanCard, Quote,
  ResultToolbar, Segmented, Segments, Sparkline, StatCard, StepDots, Tag, TimelineLegend, TodoCard, WeekTimeline, WorkRow,
} from "./index";

/**
 * 组件陈列（仅本地，见 app/kit.dev）。示例文字全是假的，只看样子。
 * 右上角切深浅色，对照画布上「阶段 0」那批设计稿。
 */
export function KitShowcase() {
  const [dark, setDark] = useState(false);
  const [seg, setSeg] = useState<"a" | "b">("a");
  const [picked, setPicked] = useState(true);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
  };

  return (
    <main className="mx-auto max-w-6xl space-y-10 px-6 py-8 text-foreground">
      <header className="flex items-center gap-3">
        <h1 className="text-[22px] font-bold">组件陈列 · 方案一「紫幕舞台」</h1>
        <span className="text-[12.5px] text-muted-foreground">只在本地可见，对照画布「阶段 0」设计稿</span>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={toggle}>{dark ? "切到浅色" : "切到深色"}</Button>
        </div>
      </header>

      <Section title="基础件">
        <div className="flex flex-wrap items-center gap-3">
          {(["violet", "amber", "rose", "sky", "emerald"] as const).map((t) => <IconTile key={t} icon={Sparkles} tone={t} />)}
          <Tag>中性</Tag><Tag status="primary">晒过程</Tag><Tag status="ok">已发布</Tag><Tag status="warn">待录数据</Tag><Tag status="danger">要改</Tag>
          <Chip selected>反差</Chip><Chip>悬念</Chip>
          <Segmented label="打法" value={seg} onChange={setSeg} options={[{ value: "a", label: "四大脚本" }, { value: "b", label: "起号 36 计" }]} />
          <CheckBox checked={picked} onChange={setPicked} label="示例勾选" />
          <Button variant="primary">生成 5 条选题</Button><Button>次按钮</Button><Button variant="outline">描边按钮</Button>
        </div>
        <div className="grid max-w-md gap-3">
          <Meter value={38} /><Meter value={117} max={120} warn /><Segments parts={["done", "done", "warn", "doing", "doing"]} /><StepDots total={6} done={4} current={4} />
        </div>
      </Section>

      <Section title="首页：数据卡、要你处理、时间线">
        <div className="grid gap-4 md:grid-cols-4">
          <StatCard icon={Film} title="接着上次 · 下一步" more="›" word="分镜脚本" footer="《工厂老板娘的一天》· 第 5 / 6 步"><StepDots total={6} done={4} current={4} /></StatCard>
          <StatCard icon={Calendar} tone="emerald" title="本周发布" more="今天拍什么 ›" value={2} unit="/ 5 条" footer="已发 2 · 待拍 1 · 写作中 2"><Segments parts={["done", "done", "warn", "doing", "doing"]} /></StatCard>
          <StatCard icon={BarChart3} tone="sky" title="本月已用" more="明细 ›" value={46} unit="次" footer="用得最紧：脚本生成还剩 3 次"><Sparkline values={[3, 5, 4, 8, 7, 11, 9, 13, 12, 16, 15]} /></StatCard>
          <StatCard icon={Bookmark} tone="amber" title="素材库" more="全部 ›" value={31} unit="条" footer="本周新收 4 条" />
        </div>
        <div className="grid gap-4 md:grid-cols-[1.55fr_1fr]">
          <TodoCard
            right={<Button variant="outline" size="sm"><CheckCircle className="h-3.5 w-3.5" />导入文案审稿</Button>}
            items={[
              { key: "1", icon: BarChart3, tone: "amber", title: "《同样 199 的毛衣》发了 3 天，还没录数据", desc: "填 3 个数，选题会参考真实表现", action: { label: "录数据", primary: true } },
              { key: "2", icon: ClipboardList, tone: "violet", title: "新手引导：地基还差「创作简报」", desc: "做完后各板块才用得上账号信息", action: { label: "去完成" } },
              { key: "3", icon: RefreshCw, tone: "sky", title: "1 个生成任务被打断，内容已保住", action: { label: "接着生成" } },
            ]}
          />
          <Card className="px-5 py-[18px]"><CardHeader title="上周发的 6 条" right="看月报 ›" /><p className="mt-3 text-[13px] text-muted-foreground">（上周数据卡由页面拼，这里只看卡片外框）</p></Card>
        </div>
        <Card className="px-5 py-[18px]">
          <CardHeader title="本周创作时间线" right={<TimelineLegend />} />
          <WeekTimeline days={[
            { key: "a", label: "周六 11/21", state: "done", note: "已发《同样 199 的毛衣》" },
            { key: "b", label: "周日 11/22", state: "done", note: "写完脚本" },
            { key: "c", label: "周一 今天", state: "today", note: "18:00 发《工厂老板娘》" },
            { key: "d", label: "周二 11/24", state: "empty", note: "空着，可以补一条" },
            { key: "e", label: "周三 11/25", state: "plan", note: "拍《直播间 5 件事》" },
            { key: "f", label: "周四 11/26", state: "publish", note: "发《退货 30 件之后》" },
            { key: "g", label: "周五 11/27", state: "empty", note: "空着" },
          ]} />
        </Card>
      </Section>

      <Section title="创作工作区：表单卡 + 结果">
        <div className="grid gap-[18px] lg:grid-cols-[420px_1fr]">
          <FormCard autoNote="已从账号档案带入 6 项" footer={<GenerateFooter label="生成 5 条选题" note="大约 1 分钟 · 扣 1 次选题额度" />}>
            <FormSection n={1} title="来自上一步" hint="换一条"><CarriedCard from="来自创作方向" title="车间里的工序揭秘"><Tag status="primary">流量型</Tag></CarriedCard></FormSection>
            <FormSection n={2} title="爆款元素" hint="已选 2 个"><div className="flex flex-wrap gap-[7px]"><Chip selected>反差</Chip><Chip>怀旧</Chip><Chip selected>成本</Chip></div></FormSection>
            <FormSection n={3} title="打法"><Segmented full label="打法" value={seg} onChange={setSeg} options={[{ value: "a", label: "四大脚本" }, { value: "b", label: "起号 36 计" }]} /></FormSection>
          </FormCard>
          <div className="space-y-3">
            <ResultToolbar title="选题方案" meta="5 条 · 已选 1 条"><Button variant="outline">全选</Button><Button variant="primary">带 1 条去写脚本 ›</Button></ResultToolbar>
            <PickCard
              no="01" title="工厂老板娘的一天：凌晨四点的车间" checked={picked} onCheck={setPicked}
              tags={[{ text: "晒过程", primary: true }, { text: "反差" }, { text: "人群" }]}
              cells={[{ label: "目的", text: "让人信便宜是工厂直出" }, { label: "开头", text: "“凌晨四点，车间的灯先亮了。”" }, { label: "结构", text: "早、中、晚三段" }, { label: "结尾", text: "问观众想看哪道工序" }]}
              actions={<><IconAction icon={Bookmark} label="收藏" /><IconAction icon={FileText} label="写脚本" /></>}
            />
            <DocCard title="口播脚本示例">
              <h3>开场钩子</h3><blockquote><p>凌晨四点，车间的灯先亮了。</p></blockquote>
              <h3>事件</h3><p>今天带你看一件毛衣，从纱线到出厂，要过几道手……</p>
            </DocCard>
          </div>
        </div>
      </Section>

      <Section title="地基、列表、会员">
        <div className="grid gap-3.5 md:grid-cols-3">
          <DimensionCard icon={Users} tone="violet" name="人设定位" no="01" conclusion="在车间里长大的工厂老板娘" reason="前采里她能讲清每道工序" action={<Button variant="outline" size="sm">改这条</Button>} />
          <MaterialCard kind="AI 建议" kindStatus="primary" source="来自 起号开篇" date="11/18" footer={<Button size="sm">用这个开头</Button>}><Quote>“199 的毛衣，可能比 599 的羊毛还多。”</Quote></MaterialCard>
          <MaterialCard kind="真实素材" kindStatus="ok" source="自己记的" date="11/19" title="客户退了 30 件，说袖口一洗就松" />
        </div>
        <WorkRow
          thumbIcon={Film} thumbClass="from-violet-400 to-violet-700" title="工厂老板娘的一天：凌晨四点的车间" highlight
          tags={<Tag status="primary">晒过程</Tag>}
          stages={CREATION_FLOW.map((s, i) => ({ name: s.short, done: i < 4 }))} current={4}
          right={<><span className="text-[11.5px] text-muted-foreground">计划今天 18:00 发</span><Button variant="primary" size="sm">接着做分镜 ›</Button></>}
        />
        <div className="grid gap-4 pt-2 md:grid-cols-3">
          <PlanCard icon={Target} tone="emerald" name="基础会员" desc="偶尔做内容" price="¥49" period="/ 月" features={[{ text: "每个功能 50 次 / 月", on: true }, { text: "深度研究", on: false }]} action={<Button className="w-full">换成基础会员</Button>} />
          <PlanCard icon={Crown} tone="violet" name="专业会员" desc="稳定日更" price="¥99" period="/ 月" hot badge="推荐 · 当前套餐" features={[{ text: "每个功能 120 次 / 月", on: true }, { text: "深度研究", on: true }]} action={<button type="button" className="hero-btn h-11 w-full rounded-xl text-[13.5px]">续费一个月</button>} />
          <PlanCard icon={Zap} tone="amber" name="高频会员" desc="多个号、团队" price="¥199" period="/ 月" features={[{ text: "每个功能 300 次 / 月", on: true }, { text: "深度研究", on: true }]} action={<Button variant="primary" className="w-full">升级高频会员</Button>} />
        </div>
      </Section>

      <Section title="状态">
        <div className="grid gap-4 md:grid-cols-3">
          <EmptyPanel icon={Lightbulb} title="选题会出现在这里" desc="左边大部分已经从档案带好了" steps={["看一眼条件", "点生成", "勾几条带走"]} />
          <GeneratingPanel title="正在写口播脚本…" meta="已用 42 秒 · 离开这页也会接着写" steps={[{ label: "读档案和选题", state: "done" }, { label: "写初稿", state: "done" }, { label: "体检", state: "now" }, { label: "定点润色", state: "todo" }]} partial="凌晨四点，车间的灯先亮了。" onStop={() => {}} />
          <FailedPanel desc="模型那边超时了，写到一半的内容已经保住" tips={["直接点重试", "换个时间再试"]} actions={<><Button variant="outline">复制条件</Button><Button variant="primary">重试</Button></>} />
        </div>
      </Section>

      <footer className="flex gap-3 text-[12px] text-muted-foreground">
        <Camera className="h-4 w-4" /><MessageSquare className="h-4 w-4" />图标统一 lucide，1.8 线宽
      </footer>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-[13px] font-bold tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}
