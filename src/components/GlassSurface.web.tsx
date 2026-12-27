// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {View, ViewProps, ViewStyle, useColorScheme} from 'react-native';

export default function GlassSurface({interactive: _interactive, expanded=false, style, ...props}: ViewProps & {interactive?:boolean; expanded?:boolean}) {
  const dark = useColorScheme() === 'dark';
  const surface = {
    transition: 'background-color 160ms ease-out',
    backgroundColor: expanded ? dark ? '#071118EF' : '#FFFFFFF2' : dark ? '#172A31DA' : '#FFFFFFDC',
    borderWidth: 1,
    borderColor: dark ? '#FFFFFF20' : '#FFFFFFB0',
    backdropFilter: 'blur(20px) saturate(145%)',
    WebkitBackdropFilter: 'blur(20px) saturate(145%)',
  } as ViewStyle;
  const {dataSet, ...rest} = props as ViewProps & {dataSet?:Record<string,string>};
  const attributes = {dataSet:{...dataSet, velunivoGlass:'true'}};
  return <View {...rest} {...attributes} style={[style, surface]} />;
}
