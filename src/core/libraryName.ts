// SPDX-License-Identifier: AGPL-3.0-only
export type LibraryName = {text:string; seed:string; revision:number};
export const blankName:LibraryName = {text:'',seed:'',revision:0};

/** Only an explicit replacement (address suggestion or form reset) seeds
 * another native field. A keystroke must never remount it or move its caret. */
export function replaceName(current:LibraryName, text:string, onlyIfEmpty=false):LibraryName {
  if(current.text===text || (onlyIfEmpty && current.text)) return current;
  return {text,seed:text,revision:current.revision+1};
}

export function editName(current:LibraryName, text:string):LibraryName {
  return {...current,text};
}

export function nameInput(draft:LibraryName, ios:boolean) {
  return ios ? {defaultValue:draft.seed} : {value:draft.text};
}
