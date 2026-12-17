import { createWidget } from 'expo-widgets';

import { layout } from '@/widgets/layout';
import { WIDGET_NAMES, type WidgetKind, type WidgetProps } from '@/widgets/types';

// Registers the widgets with the system. Importing this file is what saves the layout for the widget to
// use, so it is imported once at startup (lib/widgetSync.ios.ts). The names must match app.json.
export const WIDGETS = Object.fromEntries(
  (Object.keys(WIDGET_NAMES) as WidgetKind[]).map((kind) => [kind, createWidget<WidgetProps>(WIDGET_NAMES[kind], layout)]),
) as Record<WidgetKind, ReturnType<typeof createWidget<WidgetProps>>>;
