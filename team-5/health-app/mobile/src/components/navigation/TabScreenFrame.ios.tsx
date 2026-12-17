import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';

/** The chat composer is fixed, so protect it with the native tab controller's bottom inset.
 * Chat disables automatic scroll insets to avoid counting that same inset twice. */
export function TabScreenFrame({ children }: { children: React.ReactNode }) {
  const frame = useRef<View>(null);
  const [top, setTop] = useState(0);
  return <View ref={frame} style={{ flex: 1 }} onLayout={() => frame.current?.measureInWindow((_x, y) => setTop(y))}>
    <SafeAreaView edges={{ bottom: true }} style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={{ flex: 1 }}>{children}</KeyboardAvoidingView>
    </SafeAreaView>
  </View>;
}
