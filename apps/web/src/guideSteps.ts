import type {Episode} from "./lib/supabase";

export type TourPage="overview"|"network"|"episodes"|"characters"|"voices"|"automation"|"assets"|"publishing"|"channels"|"finances";
export type Step={page:TourPage;heading:string;intro:string;tasks:string[];optional?:boolean};

export function guideSteps(owner:boolean):Step[]{
 return [
  {page:"overview",heading:"Choose what to work on",intro:"Overview shows your network totals and the decisions waiting for you.",
   tasks:["Open a pending review to see the episode and its version. You can read it without approving anything.",
    "For a show in progress, open Launch checklist and choose your episode. It will suggest the next action.",
    "For a new series, start with the network setup. For an existing series, go straight to the cast."]},
  ...(owner?[{page:"network" as const,heading:"Set up the world",intro:"Network Studio controls the sports, series, leagues and teams behind your website.",
   tasks:["Check that the sport and series exist. Create only the records you need, then add leagues and teams as appropriate.",
    "Under Homepage, choose the latest website release or pin an episode. Custom text and artwork stay pinned until you change them.",
    "Check changes before updating the homepage or the public status of a sport."]}]:[]),
  {page:"characters",heading:"Create or reuse a character",intro:"Character Design keeps each character’s appearance consistent across episodes.",
   tasks:["Select a character from the roster or use + Create character. Check the series, role and appearance.",
    "Save the design brief. Upload artwork you can use or review the cost before generating it. Approve the reference you want to reuse.",
    "Check Assigned voice. Manage Voice opens Voice Studio for this character. Skip casting if the saved voice already fits."]},
  {page:"voices",heading:"Choose a recurring voice",intro:"Voice Studio lets you compare performances before assigning a voice to a character.",
   tasks:["Select a character and open My Voices. Built-in voices support private tests on Free. Shared voices require paid API access even when saved.",
    "Choose Compare A or B and enter a line. Choose Test dialogue and confirm a new read. Play Your dialogue or replay it later in Saved dialogue.",
    "Add a voice to My Voices if needed. Confirm usage rights and choose Assign A or B permanently. Auditions stay private. Record episode lines in Assets & Animation."]},
  {page:"network",heading:"Draft the episode and link its cast",intro:"The Episodes tab in Network Studio is where you write a synopsis and connect the people in the story.",
   tasks:["Choose Episodes, then + New episode or an existing draft. Check the series, episode number and title.",
    "Write the story synopsis and select the cast. Make sure every speaker is linked before review.",
    "Use Save episode to keep a draft. When ready, check Submit for story review and save again."]},
  {page:"episodes",heading:"Review the story and authorize production",intro:"Episode Studio is your catalog and approval queue. The action on each episode depends on its stage.",
   tasks:["Find the episode by number and title. Choose Review story. Read the synopsis, story beats and full script where available. Check names, dialogue and continuity.",
    "Request changes with a note if revisions are needed. After story approval, choose Authorize production for a separate decision.",
    "A producing episode can move to Production Engine. If the action says Review release, skip ahead to the final review."]},
  {page:"automation",heading:"Prepare the script and storyboard",intro:"Production Engine manages creative jobs, script review and storyboard frames.",
   tasks:["Choose the episode and check Recent jobs first. A free creative brief helps you plan. For a paid script, queue a script draft and confirm Run.",
    "Review a complete draft before choosing Approve and save episode script. An approved revision changes the episode version.",
    "In Storyboard Pipeline, select that version and prepare the storyboard. For browser animation, import or generate the artwork and approve all six frames."]},
  {page:"assets",heading:"Assemble and approve the video",intro:"Assets & Animation is where production dialogue, clips and the final video come together.",
   tasks:["Check the episode in both the renderer and the asset library. For dialogue, select a speaker, paste a line from the approved script and set its start time.",
    "Record or generate each take and approve the ones to mix. Render the six frames, check captions and audio, then save the draft for review.",
    "You can also import a finished video as Final assembled MP4. Watch and approve the final MP4 in the private library before packaging."]},
  {page:"publishing",heading:"Package the website release",intro:"Publishing Center prepares the website premiere and checks the saved package for problems.",
   tasks:["Select the episode and approved MP4. Enter a title and description, then choose an optional thumbnail.",
    "Watch the entire video. Verify rights, format, audio, captions and thumbnail before checking each item.",
    "Save the release package and run release QA. Resolve blockers, save and rerun QA after changes. Once it passes, request explicit release approval."]},
  {page:"episodes",heading:"Review the final release",intro:"Return to Episode Studio for the editorial decision after quality checks pass.",
   tasks:["Find the correct episode and choose Review release. Verify the version matches the package you watched.",
    "Approve it or request changes with a clear note. Approval leaves the website premiere for a separate confirmation."]},
  {page:"publishing",heading:"Publish on Tunnel Walk Media",intro:"Your website is the primary channel. You can keep a release exclusive to the site.",
   tasks:["Select the approved episode. Choose Publish to website for immediate playback, or set a local date and time and confirm Schedule premiere.",
    "Check the time zone. Reschedule or cancel before it goes live. The site checks every minute with the portal closed. Refresh release to verify playback.",
    "For optional social posts, download edited drafts before leaving. Test the website link and post manually to Instagram, Threads or YouTube."]},
  {page:"channels",optional:true,heading:"Set up social channels",intro:"Channels is the owner’s connection screen for optional distribution on YouTube, Instagram and Threads.",
   tasks:["Check setup for the platform you want. If it needs a developer app, register the displayed callback and save the named secrets in Supabase.",
    "Connect the account when ready. Review and post your platform drafts separately. Website releases do not require a social login."]},
  {page:"finances",optional:true,heading:"Check spending before paid work",intro:"Revenue & Costs is a preview. Live revenue and cost reports are not available here yet.",
   tasks:["Use Character Design to check the shared production budget before running image or script jobs.",
    "Check voice credits in ElevenLabs separately. Return to Overview to pick the next episode."]}
 ];
}
export const updates:{page:TourPage;title:string;copy:string}[]=[
 {page:"voices",title:"Replay saved dialogue",copy:"Replay saved reads for free. My Voices now labels shared voices that require paid API access for new dialogue. Test dialogue checks the plan when available."},
 {page:"episodes",title:"Read the whole story",copy:"Choose Review story to compare the saved beats and complete script before you decide."},
 {page:"publishing",title:"Schedule a website premiere",copy:"After release approval, confirm a local time, reschedule or cancel. The website can premiere with the portal closed. Social drafts are yours to post manually."},
 {page:"characters",title:"One place to manage voices",copy:"Character Design shows the assigned voice. Manage Voice takes you directly to that character’s auditions."},
 {page:"network",title:"Episode setup and casting",copy:"Write the synopsis and link speakers in Network Studio → Episodes before submitting the story."},
 {page:"assets",title:"Dialogue and animation",copy:"Time lines to the approved script, review takes and assemble your motion comic in the browser."},
 {page:"channels",title:"Optional connections",copy:"Check developer setup for YouTube, Instagram and Threads in Channels."}
];

export type Readiness={
 id:string;title:string;stage:string;version:number;script:boolean;
 characters:{name:string;art:boolean;voice:boolean}[];
 panels:number;approved:number;assets:number;master:boolean;selected:boolean;
 premiere?:{run_at:string;paused:boolean};
 release:string|null;qa:string;blockers:string[];
};
export function defaultEpisode(episodes:Episode[]){
 return episodes.find(e=>["awaiting_release_approval","release_approved","awaiting_story_approval","story_approved"].includes(e.stage))
  ??episodes.find(e=>["producing","qa","scheduled"].includes(e.stage))
  ??episodes.find(e=>["idea","writing"].includes(e.stage))
  ??episodes.find(e=>e.stage==="published")??episodes[0];
}
type Next={page:TourPage;task:string};
export function nextAction(r:Readiness):Next{
 switch(r.stage){
  case "idea":case "writing":return {page:"network",task:"Finish the synopsis and cast. Select Submit for story review and save the episode."};
  case "awaiting_story_approval":return {page:"episodes",task:"Choose Review story. Check character references and recurring voices, then compare the story beats with the script before deciding."};
  case "story_approved":return {page:"episodes",task:"The story is approved. Choose Authorize production to review the next decision."};
  case "awaiting_release_approval":return {page:"episodes",task:"Choose Review release and verify the final version before deciding."};
  case "release_approved":return {page:"publishing",task:"Choose a local premiere time or publish immediately. Confirm only when ready."};
  case "published":return {page:"publishing",task:"The episode is published. Test the website player. Social sharing is optional."};
  case "scheduled":return {page:"publishing",task:r.premiere?.paused?"Premiere paused. Check access, QA, approval and the master in Publishing Center.":"Check the release schedule and verify playback once the episode is public."};
  case "archived":return {page:"episodes",task:"This episode is archived. Select an active episode to continue."};
  case "producing":case "qa":break;
  default:return {page:"episodes",task:"Check the episode status and resolve any hold before continuing."};
 }
 if(!r.script)return {page:"automation",task:"Review and approve a complete script for this episode. Check existing jobs before generating another draft."};
 if(!r.master)return {page:r.approved===6?"assets":"automation",task:r.approved===6?
  "Review dialogue, assemble the six approved frames and approve the final MP4.":
  "Prepare and approve six frames for browser animation, or import and approve a finished MP4 in Assets & Animation."};
 if(!r.selected)return {page:"publishing",task:"Choose the approved master, complete the release details and rights checks, then save the package."};
 if(r.qa==="blocked")return {page:"publishing",task:"Resolve the QA blockers below. Save changes and run release QA again."};
 if(r.qa!=="passed")return {page:"publishing",task:"Run release QA on the saved package and review the results."};
 return {page:"publishing",task:"QA passed. Request explicit release approval, then review the release in Episode Studio."};
}
