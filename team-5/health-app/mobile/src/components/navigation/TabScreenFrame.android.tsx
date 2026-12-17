import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';

/** Android draws edge-to-edge, so adjustResize no longer lifts the fixed chat composer.
 * Pad by the keyboard overlap instead; the offset converts the keyboard's window Y into this frame. */
export function TabScreenFrame({ children }: { children: React.ReactNode }) {
  const frame = useRef<View>(null);
  const [top, setTop] = useState(0);
  return <View ref={frame} style={{ flex: 1 }} onLayout={() => frame.current?.measureInWindow((_x, y) => setTop(y))}>
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={{ flex: 1 }}>{children}</KeyboardAvoidingView>
  </View>;
}
