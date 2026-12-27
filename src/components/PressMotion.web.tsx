// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import { Pressable, PressableProps } from 'react-native';
const feedback = {dataSet:{velunivoMotion:'button'}};
export default function PressMotion(props: PressableProps) {
  return <Pressable {...feedback} {...props} />;
}
