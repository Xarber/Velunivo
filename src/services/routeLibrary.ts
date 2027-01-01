// SPDX-License-Identifier: AGPL-3.0-only
import {noteEntityEdit} from './entityEdits';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {createRouteArchive} from '../core/routeArchive';

const routes=createRouteArchive(AsyncStorage,noteEntityEdit);
export const loadSavedRoutes=routes.load;
export const recentReplayRoutes=routes.recentForReplay;
export const loadRoutePreviews=routes.previews;
export const subscribeRoutes=routes.subscribe;
export const saveRoute=routes.save;
export const removeRoute=routes.remove;
