-- SPDX-License-Identifier: AGPL-3.0-only
-- Run only in the owner's logged-in GUI. Never compile an incoming string.
on run argv
    set actionKey to item 1 of argv
    set heading to "Velunivo inspector"
    if actionKey is "online" then
        display notification "Read-only requests are available. You approve each one here. Close the local runner to stop." with title heading
        return
    else if actionKey is "offline" then
        display notification "Requests stopped. Verify the starting lamp state if you used the power button." with title heading
        return
    else if actionKey is "closed" then
        display notification "Test ended. Check that the scooter and both lamps are back in their original state." with title heading
        return
    end if
    set replyID to item 2 of argv
    set modeText to item 3 of argv
    set timeLeft to (item 4 of argv) as integer
    set titleText to heading & " · " & (text 1 thru 8 of replyID)
    if actionKey is "compare-ready" then
        set stepText to "Compare two stationary readings? Keep the scooter still and leave all settings unchanged."
    else if actionKey is "lamps-ready" then
        set stepText to "Compare both lamps off, on, then off again? Only proceed if both are off to begin with. You operate the power button yourself."
    else if actionKey is "before" then
        set stepText to "Read the stationary scooter now to record the starting state."
    else if actionKey is "after" then
        set stepText to "Keep the scooter still. Read the same scooter again without changing settings."
    else if actionKey is "off" then
        set stepText to "Check that both lamps are OFF, then read the stationary scooter."
    else if actionKey is "on" then
        set stepText to "Use the scooter power button to turn the lamps ON. Only proceed if both are lit. Read again."
    else if actionKey is "restored" then
        set stepText to "Return both lamps to OFF with the power button. Confirm both are off and read again."
    else
        return replyID & linefeed & "stop"
    end if
    set isReady to actionKey ends with "-ready"
    set yesText to "Choose reading"
    set helpText to "In the connected inspector, click Read inspection and save the NEW snapshot before choosing it here."
    if isReady then
        set yesText to "Ready"
        set helpText to "The tester receives change indices and comparison flags. Only changed values are kept on this Mac. No settings are written."
    end if
    set bodyText to stepText & return & return & helpText & return & return & modeText & " · Read only · " & timeLeft & " s to reply"
    try
        display notification stepText with title titleText subtitle "Reply in the local dialog"
        set replyBox to display dialog bodyText buttons {"Stop all", "Cancel", yesText} default button "Cancel" cancel button "Cancel" with title titleText giving up after timeLeft
        if gave up of replyBox then return replyID & linefeed & "timeout"
        if button returned of replyBox is "Stop all" then return replyID & linefeed & "stop"
        if isReady then return replyID & linefeed & "ready"
        set selectedReading to choose file of type {"public.json"} with prompt "Select the new Velunivo read-only snapshot"
        return replyID & linefeed & "file" & linefeed & POSIX path of selectedReading
    on error number -128
        return replyID & linefeed & "cancel"
    end try
end run
