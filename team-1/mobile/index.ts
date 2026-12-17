// Background tasks must be defined before the app renders, including when iOS wakes FridgePal with no
// screen (arriving at a grocery store). So they load first, then Expo Router starts the app.
import './src/lib/storeGeofence';
import 'expo-router/entry';
