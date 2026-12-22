export const issuer: 'https://id.xcenter.it';
export type AccountIssue = 'email_reauthorization_required';
export type ConnectionStatus = 'active' | AccountIssue;
export function getAccountIssue(error:unknown):AccountIssue|undefined;
export function readConnectionStatus(readProfile:()=>Promise<unknown>):Promise<ConnectionStatus>;
export class XCenterError extends Error {
  status: number;
  body: unknown;
  retryAfter: string | null;
}
export type Json = null | boolean | number | string | Json[] | {[key:string]:Json};
export interface Options {signal?: AbortSignal}
export interface PageOptions extends Options {cursor?: string}
export interface RevisionOptions extends Options {revision: number}
export interface RecordWrite<T extends Json = Json> {data: T; public: boolean; readers?: string[]}
export interface StoredRecord<T extends Json = Json> {id: string; revision: number; public: boolean; sha256:string; data: T; shared?: boolean}
export interface RecordPage<T extends Json = Json> {records: StoredRecord<T>[]; nextCursor?: string | null}
export interface Records {
  list<T extends Json = Json>(collection:string, options?:PageOptions):Promise<RecordPage<T>>;
  get<T extends Json = Json>(collection:string, id:string, options?:Options):Promise<StoredRecord<T>>;
  put<T extends Json = Json>(collection:string, id:string, body:RecordWrite<T>, options:RevisionOptions):Promise<Omit<StoredRecord<T>,'data'|'shared'>>;
  delete(collection:string, id:string, options:RevisionOptions):Promise<{ok:true}>;
}
export type Profile = {username:string;givenName?:string;surname?:string;avatar?:string|null;verified?:boolean;admin?:boolean};
export type UserInfo = {sub:string;name?:string;given_name?:string;family_name?:string;preferred_username?:string;picture?:string;email?:string;email_verified?:boolean;age_range?:'child'|'teen'|'adult'};
export type BackupSelection = {records:string[]|null;files:'none'|'all'|'browseable'|'editable'};
export type AppBackup = {id:string;sha256:string;version:number;created:number;bytes:number;records:number;files:number;appCreated:boolean;requested:number|null;selection:BackupSelection};
export type BackupPolicy = {version:number;restore:boolean;selection:BackupSelection};
export type FileEntry = {id:string;favorite?:boolean;name:string;size:number;created:number;sha256:string};
export type Folder = {id:string;name:string};
export interface PublicClient {
  discover(options?:Options):Promise<Record<string,unknown>>;
  profile(username:string, options?:Options):Promise<Profile>;
  avatarUrl(username:string):string;
  avatar(username:string,options?:Options):Promise<Response>;
  appIconUrl(registrationId:string):string;
  appIcon(registrationId:string,options?:Options):Promise<Response>;
  listRecords<T extends Json = Json>(client:string,collection:string,options?:PageOptions):Promise<RecordPage<T>>;
  getRecord<T extends Json = Json>(client:string,collection:string,id:string,options?:Options):Promise<StoredRecord<T>>;
}
export interface ChunkedFile {name:string;size:number;folder?:string|null}
export interface UploadProgress {id:string;received:number;total:number}
export interface FileTransfers<File> {
  start(file:File,options?:Options):Promise<{id:string;chunkSize:number}>;
  status(id:string,options?:Options):Promise<{id:string;chunkSize:number;size:number;received:number;committed:boolean}>;
  append(id:string,chunk:{position:number;content:string},options?:Options):Promise<{received:number}>;
  complete(id:string,options?:Options):Promise<{id:string}>;
  cancel(id:string,options?:Options):Promise<{ok:true}>;
}
export type LibraryKind = 'library'|'photos'|'music'|'recordings'|'notes'|'pdfs'|'code'|'zip'|'apps'|'vector'|'models'|'spreadsheets'|'presentations';
export type AppFolder = {id:string;name:string;kind?:LibraryKind;browseable:boolean;editable?:boolean;writable?:boolean;created:number;size:number};
export type AppFolderInput = {name:string;folder?:string|null;kind?:'regular'|LibraryKind;browseable?:boolean;editable?:boolean;writable?:boolean};
export type AppUpload = ChunkedFile & {browseable?:boolean;editable?:boolean;writable?:boolean};
export type ServiceUpload = {name:string;size:number};
export type AppFileEntry = FileEntry & {browseable:boolean;editable:boolean;writable?:boolean};
export interface ContainerFiles<File> {
  transfers:FileTransfers<File>;
  uploadChunks(file:File,readChunk:(offset:number,length:number)=>string|Promise<string>,options?:Options & {id?:string;onProgress?:(progress:UploadProgress)=>void}):Promise<{id:string}>;
  list(options?:PageOptions):Promise<{files:AppFileEntry[];nextCursor:string|null}>;
  get(id:string,options?:Options):Promise<AppFileEntry>;
  download(id:string,options?:Options):Promise<Response>;
  delete(id:string,options?:Options):Promise<{ok:true}>;
}
export interface UserAppFiles extends ContainerFiles<AppUpload> {
  list(options?:PageOptions & {folder?:string|null}):Promise<{files:AppFileEntry[];folders:AppFolder[];breadcrumbs:Omit<AppFolder,'size'>[];rootWritable?:boolean;canUpload?:boolean;canCreate?:boolean;nextCursor:string|null}>;
  getRootAccess(options?:Options):Promise<{rootWritable:boolean}>;
  setRootAccess(rootWritable:boolean,options?:Options):Promise<{rootWritable:boolean}>;
  createFolder(folder:AppFolderInput,options?:Options):Promise<{id:string}>;
  updateFolder(id:string,patch:Partial<AppFolderInput>,options?:Options):Promise<{ok:true;parent?:string|null;kind?:'regular'|LibraryKind}>;
  deleteFolder(id:string,options?:Options & {recursive?:boolean}):Promise<{ok:true}>;
  setVisibility(id:string,visibility:{browseable:boolean;editable?:boolean;writable?:boolean},options?:Options):Promise<{ok:true}>;
  setBrowseable(id:string,browseable:boolean,options?:Options):Promise<{ok:true}>;
}
export interface PeerSession {id:string;proof:string;expiresIn:number}
export interface PeerJSSession {host:string;port:number;id:string;key:string;token:string;path:string;connectWithin:number}
export type PeerMessageType = 'offer' | 'answer' | 'candidate' | 'hangup';
export interface PeerMessage {type:PeerMessageType;data:{[key:string]:Json}}
export interface AccountSummary {storage:{used:number;capacity:number};connectedApps:number}
export type PublicProfileField = 'username' | 'givenName' | 'surname' | 'picture';
export interface AccountPermission {scope:string;required:boolean;enabled:boolean;canEnable:boolean;address?:string}
export interface DavCollection {id:string;label:string;kind:'caldav'|'carddav';read:boolean;write:boolean}
export interface DavResource {name:string;etag:string|null}
export interface DavClient {
  collections(options?:Options):Promise<{collections:DavCollection[]}>;
  resources(collection:string,options?:Options):Promise<{resources:DavResource[];truncated:boolean}>;
  get(collection:string,name:string,options?:Options):Promise<DavResource & {content:string}>;
  create(collection:string,name:string,content:string,options?:Options):Promise<{ok:true;etag:string|null}>;
  replace(collection:string,name:string,content:string,etag:string,options?:Options):Promise<{ok:true;etag:string|null}>;
  remove(collection:string,name:string,etag:string,options?:Options):Promise<{ok:true;etag:string|null}>;
}
export interface UserClient {
  dav:DavClient;
  account:{
    visibility(options?:Options):Promise<{fields:PublicProfileField[]}>;
    updateVisibility(fields:readonly PublicProfileField[],options?:Options):Promise<{fields:PublicProfileField[]}>;
    apps(options?:Options):Promise<{apps:{client:string;label:string;verified:boolean}[]}>;
    permissions(client:string,options?:Options):Promise<{permissions:AccountPermission[]}>;
    disablePermission(client:string,scope:string,options?:Options):Promise<{permissions:AccountPermission[]}>;
  };
  accountOverview(options?:Options):Promise<AccountSummary>;
  peers:{
    openPeerJS(settings:{discoverable:boolean;id?:string},options?:Options):Promise<PeerJSSession>;
    renewPeerJS(session:Pick<PeerJSSession,'key'>,options?:Options):Promise<{ok:true}>;
    closePeerJS(session:Pick<PeerJSSession,'key'>,options?:Options):Promise<{ok:true}>;
    open(settings:{discoverable:boolean},options?:Options):Promise<PeerSession>;
    list(peer:PeerSession,options?:Options):Promise<{peers:string[]}>;
    receive(peer:PeerSession,options?:Options):Promise<{messages:(PeerMessage & {from:string})[]}>;
    send(peer:PeerSession,message:PeerMessage & {to:string},options?:Options):Promise<{accepted:true}>;
    close(peer:PeerSession,options?:Options):Promise<{ok:true}>;
  };
  userInfo(options?:Options):Promise<UserInfo>;
  connectionStatus(options?:Options):Promise<ConnectionStatus>;
  avatar(options?:Options):Promise<Response>;
  friends(options?:Options):Promise<{friends:{username:string;sub?:string}[]}>;
  trackedItems:{
    list(options?:Options):Promise<{items:TrackedItem[]}>;
    history(id:string,options?:Options & {before?:number}):Promise<{history:TrackedItem[]}>;
    create(data:TrackedData,options?:Options):Promise<{id:string;revision:number}>;
    update(id:string,revision:number,data:Partial<TrackedData>,options?:Options):Promise<{id:string;revision:number}>;
  };
  records:Records;
  appFiles:UserAppFiles;
  appBackups:{
    list(options?:Options):Promise<{policy:BackupPolicy;allowApp:boolean;snapshots:AppBackup[]}>;
    create(options?:Options):Promise<AppBackup>;
    delete(id:string,options?:Options):Promise<{ok:true}>;
    requestRestore(id:string,options?:Options):Promise<{pending:true}>;
    managementURL():URL;
  };
  sharedRecords:{
    list<T extends Json = Json>(client:string,collection:string,options?:PageOptions):Promise<RecordPage<T>>;
    get<T extends Json = Json>(client:string,collection:string,id:string,options?:Options):Promise<StoredRecord<T>>;
  };
  files:{
    transfers:FileTransfers<ChunkedFile>;
    uploadChunks(file:ChunkedFile,readChunk:(offset:number,length:number)=>string|Promise<string>,options?:Options & {id?:string;onProgress?:(progress:UploadProgress)=>void}):Promise<{id:string}>;
    list(options?:Options & {folder?:string|null}):Promise<{files:FileEntry[];folders:(Folder & {size:number})[];breadcrumbs:Folder[]}>;
    get(id:string,options?:Options):Promise<FileEntry>;
    download(id:string,options?:Options):Promise<Response>;
    upload(file:{name:string;content:string;folder?:string|null},options?:Options):Promise<{id:string}>;
    update(id:string,change:{name?:string;folder?:string|null},options?:Options):Promise<{ok:true}>;
    delete(id:string,options?:Options):Promise<{ok:true}>;
    createFolder(folder:{name:string;folder?:string|null;kind?:'regular'|LibraryKind},options?:Options):Promise<{id:string}>;
    updateFolder(id:string,change:{name?:string;folder?:string|null},options?:Options):Promise<{ok:true}>;
    deleteFolder(id:string,options?:Options & {recursive?:boolean}):Promise<{ok:true}>;
    listShared(options?:Options):Promise<{incoming:(FileEntry & {from:string})[]}>;
    getShared(id:string,options?:Options):Promise<FileEntry & {from:string}>;
    downloadShared(id:string,options?:Options):Promise<Response>;
  };
}
export function createPublicClient(options?:{fetch?:typeof fetch}):PublicClient;
export function createUserClient(options:{clientId:string;getAccessToken:()=>string|Promise<string>;fetch?:typeof fetch}):UserClient;
export function createTransport(options?:{getAccessToken?:()=>string|Promise<string>;fetch?:typeof fetch}):
  (path:string,options?:Options & {method?:string;body?:Json;revision?:number;binary?:boolean;peerProof?:string})=>Promise<unknown>;
export function createAppFiles(request:ReturnType<typeof createTransport>,clientId:string,service:true):ContainerFiles<ServiceUpload>;
export function createAppFiles(request:ReturnType<typeof createTransport>,clientId:string,service?:false):UserAppFiles;
export function createRecords(request:ReturnType<typeof createTransport>,clientId:string):Records;

export const scopes: readonly ['openid','profile','email','age_range','app_data','friends','offline_access','files_read','files_write','tracked_own','tracked_read','tracked_write','tracked_read_all','tracked_write_all','shared_files_read','account_overview','account_manage'];
export type PublicScope = (typeof scopes)[number];
export interface OAuthTransaction {state:string;nonce:string;verifier:string;expiresAt:number}
export interface PublicTokens {access_token:string;token_type:string;id_token?:string;refresh_token?:string;expires_in?:number;scope?:string}
export function createPublicOAuthClient(options:PublicConfigOptions & {
  fetch?:typeof fetch;crypto?:Crypto;verifyRS256?:(jwt:string,key:JsonWebKey)=>boolean|Promise<boolean>;now?:()=>number;
}):{
  begin(options?:{scopes?:readonly PublicScope[];promptConsent?:boolean}):Promise<{url:URL;transaction:OAuthTransaction}>;
  complete(callback:string|URL,transaction:OAuthTransaction,options?:Options):Promise<{tokens:PublicTokens;identity:UserInfo}>;
  refresh(refreshToken:string,subject:string,options?:Options):Promise<{tokens:PublicTokens;identity:UserInfo}>;
  issuerSignOutURL():URL;
};
export interface PublicConfigOptions {
  clientId?:string;redirectUri?:string;scopes?:readonly PublicScope[];
  config?:Record<string,unknown>;env?:{XCENTER_CLIENT_ID?:string;XCENTER_REDIRECT_URI?:string};
}
export function publicConfig(options?:PublicConfigOptions):{clientId:string;redirectUri?:string;scopes:readonly PublicScope[]};
export function loadPublicConfig(options?:PublicConfigOptions & {file?:string;fetch?:typeof fetch}):Promise<ReturnType<typeof publicConfig>>;

export {createSessionTokenSource, type SessionTokens} from "./session.js";

export type TrackedData={name:string;icon?:string;battery?:number|null;location?:{latitude:number;longitude:number}|null;fields?:Array<{label:string;icon:string;value:string|number|boolean}>};
export type TrackedItem={id:string;client:string;actor:string;updated:number;revision:number;data:TrackedData};
