export const sections = [
  { id: 'home', name: '后台首页', icon: 'home' },
  { id: 'levels', name: '关卡管理', icon: 'levels' },
  { id: 'animals', name: '动物资料', icon: 'animals' },
  { id: 'releases', name: '发布管理', icon: 'folder' },
  { id: 'players', name: '玩家管理', icon: 'players' },
  { id: 'operations', name: '运营配置', icon: 'operations' },
  { id: 'analytics', name: '数据分析', icon: 'analytics' },
  { id: 'system', name: '系统管理', icon: 'system' }
] as const;
export type Section = (typeof sections)[number]['id'];
export function currentSection(): Section {
  const hash = window.location.hash.replace(/^#\/?/, '');
  return sections.find(s => s.id === hash)?.id ?? 'home';
}
