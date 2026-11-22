// app/layout.tsx
import type { Metadata } from 'next';
import './globals.css';
// 备选配色，放在 globals 之后以覆盖其中的色相变量
import './palettes.css';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { AmbientBackground } from '@/components/theme/AmbientBackground';
import { FeedbackHost } from '@/components/ui/feedback';
import { ClipboardFallback } from '@/components/ui/ClipboardFallback';
import { VersionRefreshNotice } from '@/components/ui/VersionRefreshNotice';
import { VersionChecker } from '@/components/VersionChecker';

export const metadata: Metadata = {
  title: '开物 - 懂编导的 AI 短视频搭档',
  description: '懂编导的 AI 短视频搭档：100 条编导方法、约 29 万字符编导资料，结合账号档案与人设事实卡，从创作方向、选题、脚本、分镜到拍摄交付包和发布数据复盘，板块互通、结果一键带去下一步，好内容收进素材库；高阶自由对话能出方案、做带出处的深度研究报告。',
};

// 在 React 接管前就把主题类名打上，否则首屏会先渲染成另一套配色再跳变。
// 默认值必须与 ThemeProvider 保持一致（深色），两处不同步就会闪一下。
const themeInitScript = `
(function() {
  try {
    var key = 'xiaosong-theme';
    var stored = localStorage.getItem(key);
    var theme = (stored === 'light' || stored === 'dark') ? stored : 'dark';
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    }
    // 配色方案同样要在首屏前定好，否则会先闪一下默认色再切换。
    // 默认值需与 components/theme/palettes.ts 的 DEFAULT_PALETTE 一致。
    // 紫霞（default）是 globals.css 的基准色，靠「不设 data-palette」生效
    var palette = localStorage.getItem('xiaosong-palette') || 'default';
    if (palette !== 'default') {
      document.documentElement.setAttribute('data-palette', palette);
    }
  } catch (e) {
    // 读不到存储时用默认的紫霞：只加深色，不设配色属性
    document.documentElement.classList.add('dark');
  }
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {/* 品牌字只有 2.6KB，预加载了，首屏的「开物」就不会先闪一下系统字体 */}
        <link rel="preload" href="/fonts/kaiwu-serif-900.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="min-h-screen bg-background text-foreground font-sans antialiased">
        <ThemeProvider>
          {/* 全站背景氛围层。玻璃组件需要它垫在下面才透得出色彩 */}
          <AmbientBackground />
          <div className="min-h-screen flex flex-col">
            {children}
          </div>
          <FeedbackHost />
          {/* http 访问没有剪贴板接口，不补的话全站复制按钮都失效 */}
          <ClipboardFallback />
          {/* 版本更新提示：检测到新版本时提示用户刷新 */}
          <VersionChecker />
          {/* 部署后旧标签页的版本错配，给一条明确的刷新提示 */}
          <VersionRefreshNotice />
        </ThemeProvider>
      </body>
    </html>
  );
}
