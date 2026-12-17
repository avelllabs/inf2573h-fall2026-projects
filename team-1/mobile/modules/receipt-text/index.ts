import { requireOptionalNativeModule } from 'expo-modules-core';

import type { RecognizedLine } from '../../src/lib/receiptText';

export default requireOptionalNativeModule<{ read?: (uri: string) => Promise<RecognizedLine[]> }>('ReceiptText');
