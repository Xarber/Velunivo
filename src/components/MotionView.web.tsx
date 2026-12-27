import React from 'react';
import { View, ViewProps } from 'react-native';
import {motionProps} from './WebMotion';
export default function MotionView({motionKey: _key, ...props}: ViewProps & {motionKey?: boolean}) { return <View {...motionProps('content')} {...props} />; }
