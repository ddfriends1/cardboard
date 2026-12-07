// 프로젝트 종류별 아이콘
import type { ProjectType } from '../types';
import type { IconName } from './Icon';

export const TYPE_ICON: Record<ProjectType, IconName> = { scenario: 'clapper', novel: 'book', study: 'cap', research: 'flask', brainstorm: 'bulb', free: 'blank' };
