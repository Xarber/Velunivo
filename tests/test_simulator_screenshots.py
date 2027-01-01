import importlib.util
import subprocess
import tempfile
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('simulator', Path(__file__).parents[1] / 'scripts/simulator-screenshots.py')
sim = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sim)


class SimulatorVerificationTests(unittest.TestCase):
    def test_permission_dialog_is_never_accepted_as_gallery_proof(self):
        for screen in ['explore','library','vehicles','navigation']:
            with self.assertRaises(RuntimeError):sim.verify_screen_text(['Library','Vehicles','Simulation','Allow Once','Allow While Using App'],screen)

    def test_requested_installed_type_does_not_need_a_precreated_template(self):
        import json,os
        outputs=[json.dumps({'devicetypes':[{'name':'iPhone 17 Pro','identifier':'type17'}]}),json.dumps({'runtimes':[{'identifier':'com.apple.CoreSimulator.SimRuntime.iOS-27-0','isAvailable':True}]})]
        with patch.dict(os.environ,{'VELUNIVO_CAPTURE_IPHONE_NAME':'iPhone 17 Pro','VELUNIVO_CAPTURE_MIN_IOS':'27'}),patch.object(sim,'run',side_effect=outputs):
            devices=sim.ensure_requested_device({})
            self.assertEqual(sim.select_device(devices,'iphone')[1]['deviceTypeIdentifier'],'type17')

    def test_legacy_ui_always_selects_the_owned_device(self):
        with patch.object(sim,'simulator_app',return_value=Path('/Applications/Simulator.app')),patch.object(sim,'run') as run:
            sim.open_simulator('owned-device')
            self.assertIn('owned-device',run.call_args.args)
            self.assertIn('-CurrentDeviceUDID',run.call_args.args)

    def test_ocr_parses_only_real_text_arrays_after_framework_diagnostics(self):
        self.assertEqual(sim.parse_screenshot_text('Vision: model loaded\n["Library", "Saved Places"]\n'),['Library','Saved Places'])
        with self.assertRaises(RuntimeError):sim.parse_screenshot_text('Vision: model loaded\nundefined')
        with self.assertRaises(RuntimeError):sim.parse_screenshot_text('{"screen":"Library"}')

    def test_gallery_uses_device_hub_payload_without_open_url_alert(self):
        with tempfile.TemporaryDirectory() as folder:
            artifacts = Path(folder)
            (artifacts / 'ipad.png').write_bytes(b'fixture')
            with patch.object(sim, 'ARTIFACTS', artifacts), patch.object(sim, 'orientation_supported', return_value=True), patch.object(sim, 'run') as run, patch.object(sim, 'verify_landscape'), patch.object(sim.os, 'kill'), patch.object(sim,'screenshot_text',return_value=['Library','Vehicles','Simulation']), patch.object(sim.time, 'sleep') as sleep:
                self.assertEqual(sim.capture_gallery('owned-device', 'ipad', 123), ['explore', 'library', 'vehicles', 'navigation'])
                launches = [call.args for call in run.call_args_list if 'process' in call.args]
                self.assertEqual(len(launches), 3)
                self.assertTrue(all('--payload-url' in args for args in launches))
                self.assertFalse(any('openurl' in call.args for call in run.call_args_list))
                self.assertEqual([call.args[0] for call in sleep.call_args_list], [8, 1, 6, 1, 25, 1])

    def setUp(self):
        sim.ORIENTATION_HELP=None
        self.orientation_patch=patch.object(sim,'device_is_landscape',return_value=False);self.orientation_patch.start();self.addCleanup(self.orientation_patch.stop)

    def test_landscape_verification_rejects_portrait_framebuffer(self):
        import struct
        with tempfile.TemporaryDirectory() as folder:
            image = Path(folder) / 'ipad.png'
            for width, height in [(2732, 2048), (2048, 2732)]:
                image.write_bytes(b'\x89PNG\r\n\x1a\n' + b'\0' * 8 + struct.pack('>II', width, height))
                if width > height:
                    sim.verify_landscape(image)
                else:
                    with self.assertRaisesRegex(RuntimeError, 'must be landscape'):
                        sim.verify_landscape(image)

    def test_landscape_opens_simulator_from_selected_beta_xcode(self):
        with tempfile.TemporaryDirectory() as folder:
            developer = Path(folder) / 'Xcode_beta.app/Contents/Developer'
            app = developer / 'Applications/Simulator.app'
            app.mkdir(parents=True)
            import plistlib
            (app / 'Contents').mkdir()
            (app / 'Contents/Info.plist').write_bytes(plistlib.dumps({'CFBundleIdentifier': 'com.apple.iphonesimulator'}))
            with patch.dict(sim.os.environ, {'DEVELOPER_DIR': str(developer)}), patch.object(sim, 'run') as commands, patch.object(sim.time, 'sleep'), patch.object(sim, 'best_effort', return_value=None):
                sim.landscape('owned-device')
                self.assertEqual(commands.call_args_list[0].args, ('open', '-a', str(app), '--args', '-CurrentDeviceUDID', 'owned-device'))

    def test_missing_simulator_gui_does_not_block_headless_install(self):
        with patch.dict(sim.os.environ, {'DEVELOPER_DIR': '/missing/beta/Developer'}), patch.object(Path, 'is_dir', return_value=False), patch.object(sim, 'best_effort', return_value=None):
            self.assertFalse(sim.open_simulator('owned-device'))
            with self.assertRaisesRegex(RuntimeError, 'rotate the iPad'):
                sim.landscape('owned-device')

    def test_device_hub_is_preferred_and_uses_new_rotation_menu(self):
        import plistlib
        with tempfile.TemporaryDirectory() as folder:
            developer = Path(folder) / 'Developer'
            app = developer.parent / 'Applications/DeviceHub.app'
            (app / 'Contents').mkdir(parents=True)
            (developer / 'Applications/Simulator.app').mkdir(parents=True)
            (app / 'Contents/Info.plist').write_bytes(plistlib.dumps({'CFBundleIdentifier': 'com.apple.dt.DeviceHub'}))
            with patch.dict(sim.os.environ, {'DEVELOPER_DIR': str(developer)}), patch.object(sim, 'run') as commands, patch.object(sim.time, 'sleep'), patch.object(sim, 'best_effort', return_value=None):
                sim.landscape('owned-device')
                script = next(c.args[-1] for c in commands.call_args_list if 'Rotate Left' in str(c.args[-1]))
                self.assertIn('Rotate Left', script)
                self.assertIn('Controls', script)
                self.assertIn('com.apple.dt.DeviceHub', script)
                self.assertNotIn('Landscape Left', script)

    def test_modern_headless_orientation_does_not_require_gui(self):
        with patch.object(sim, 'best_effort', return_value='orientation landscapeLeft'), patch.object(sim, 'run') as command, patch.object(sim, 'simulator_app') as gui, patch.object(sim.time, 'sleep'):
            sim.landscape('owned-device')
            command.assert_called_once_with('xcrun', 'devicectl', 'device', 'orientation', 'set', '--device', 'owned-device', 'landscapeLeft', '--timeout', '20', timeout=25)
            gui.assert_not_called()

    def test_gallery_rejects_a_production_app_before_seeding(self):
        import plistlib
        with tempfile.TemporaryDirectory() as folder:
            app=Path(folder)/'Velunivo-simulator.app';app.mkdir()
            (app/'Info.plist').write_bytes(plistlib.dumps({'CFBundleShortVersionString':'1.0.3'}))
            with patch.object(sim,'ARTIFACTS',Path(folder)),patch.object(sim,'run') as command:
                with self.assertRaisesRegex(RuntimeError,'QA build'): sim.seed_gallery('owned-device')
                command.assert_not_called()

    def test_gallery_uses_existing_screens_and_checks_app_survival(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);(root/'iphone.png').write_bytes(b'baseline')
            with patch.object(sim,'ARTIFACTS',root),patch.object(sim,'run') as command,patch.object(sim.time,'sleep'),patch.object(sim.os,'kill') as alive,patch.object(sim,'screenshot_text',return_value=['Library','Vehicles','Simulation']),patch.object(sim,'dismiss_owned_url_prompt'):
                self.assertEqual(sim.capture_gallery('owned-device','iphone',1234),['explore','library','vehicles','navigation'])
                urls=[c.args[c.args.index('--payload-url')+1] for c in command.call_args_list if '--payload-url' in c.args]
                self.assertFalse(any(c.args[1:3]==('simctl','openurl') for c in command.call_args_list))
                self.assertEqual(urls,['velunivo:///offline','velunivo:///scooter','velunivo:///?capture=navigation'])
                self.assertEqual(alive.call_count,6)

    def devices(self):
        return {'com.apple.CoreSimulator.SimRuntime.iOS-26-4': [
            {'name': 'iPad Pro', 'isAvailable': True, 'deviceTypeIdentifier': 'ipad-type', 'udid': 'existing-ipad'}],
            'com.apple.CoreSimulator.SimRuntime.iOS-27-2': [
            {'name': 'iPad Pro', 'isAvailable': True, 'deviceTypeIdentifier': 'ipad-type', 'udid': 'newer-ipad'},
            {'name': 'iPhone', 'isAvailable': True, 'deviceTypeIdentifier': 'iphone-type', 'udid': 'existing-phone'}]}

    def test_family_argument_limits_work_to_one_device(self):
        import json
        with tempfile.TemporaryDirectory() as folder, patch.object(sim, 'ARTIFACTS', Path(folder)), patch.object(sim, 'run', return_value=json.dumps({'devices': self.devices()})), patch.object(sim, 'capture') as capture:
            (Path(folder)/'Velunivo-simulator.app').mkdir()
            sim.main(['--family', 'ipad'])
            capture.assert_called_once_with(self.devices(), 'ipad')

    def test_interactive_check_uses_only_the_requested_form_factor(self):
        import json
        for family in ['iphone', 'ipad']:
            with self.subTest(family=family), tempfile.TemporaryDirectory() as folder, \
                    patch.object(sim, 'ARTIFACTS', Path(folder)), \
                    patch.object(sim, 'run', return_value=json.dumps({'devices': self.devices()})), \
                    patch.object(sim, 'capture_once') as capture:
                (Path(folder)/'Velunivo-simulator.app').mkdir()
                sim.main(['--family', family, '--explore-sheet'])
                capture.assert_called_once_with(self.devices(), family, explore_sheet=True)

    def test_focused_checks_require_every_selected_case_to_pass(self):
        import os
        swift = (Path(__file__).parents[1] / 'tests/ios/ExploreSheetUITests.swift').read_text()
        for focus, methods in [('library', ('testLandscapeLibrary',)),
                               ('editing', ('testLandscapePlaceEditor', 'testLandscapeSearch')),
                               ('rides', ('testPinnedActions', 'testSharedDirections')),
                               ('replay', ('testRecordedReplayOffset', 'testTimelineWithSampleMemory'))]:
            with self.subTest(focus=focus), patch.dict(os.environ, {'VELUNIVO_SHEET_FOCUS': focus}), \
                    patch.object(sim, 'append_log'), patch.object(sim, 'run') as command:
                for method in methods:
                    self.assertIn(f'func {method}()', swift)
                lines = [f"Test Case '-[SheetCheck.ExploreSheetUITests {method}]' passed (16.3 seconds)."
                         for method in methods]
                command.return_value = '\n'.join(lines)
                self.assertEqual(sim.check_sheet('device', 'iphone', 90), focus)
                command.assert_called_once_with('bash', 'scripts/test-explore-sheet-ios.sh', 'device', *methods, timeout=90)
                command.return_value = '\n'.join(lines[:-1])
                with self.assertRaisesRegex(RuntimeError, methods[-1]):
                    sim.check_sheet('device', 'iphone', 90)

    def test_interactive_check_does_not_accept_arbitrary_runner_flags(self):
        import os
        with patch.dict(os.environ, {'VELUNIVO_SHEET_FOCUS': '-skip-testing'}), patch.object(sim, 'run') as command:
            with self.assertRaises(ValueError):
                sim.check_sheet('device', 'ipad', 90)
            command.assert_not_called()

    def test_full_suite_requires_results_from_all_declared_ui_tests(self):
        import os, re
        swift = (Path(__file__).parents[1] / 'tests/ios/ExploreSheetUITests.swift').read_text()
        methods = re.findall(r'func (test\w+)\(\)', swift)
        self.assertCountEqual(sim.ALL_SHEET_TESTS, methods)
        with patch.dict(os.environ, {'VELUNIVO_SHEET_FOCUS': 'all'}), \
                patch.object(sim, 'append_log'), patch.object(sim, 'run', return_value='** TEST SUCCEEDED **'):
            with self.assertRaisesRegex(RuntimeError, 'Missing passing test'):
                sim.check_sheet('device', 'ipad', 90)

    def test_interactive_suite_never_uses_or_deletes_template_devices(self):
        import os
        environment = {'GITHUB_ACTIONS': 'true', 'VELUNIVO_CAPTURE_USE_TEMPLATE': '1'}
        def command(*args, **kwargs):
            if args[0] == 'bash':
                return '\n'.join(f"Test Case '-[SheetCheck.ExploreSheetUITests {method}]' passed (1 second)."
                                 for method in sim.ALL_SHEET_TESTS)
            return 'test-only-device' if args[2] == 'create' else ''
        with patch.dict(os.environ, environment), patch.object(sim, 'append_log'), \
                patch.object(sim, 'boot_and_install') as boot, \
                patch.object(sim, 'run', side_effect=command) as invocations:
            result = sim.capture_once(self.devices(), 'ipad', explore_sheet=True)
            self.assertEqual(result, ['explore-sheet'])
            boot.assert_called_once_with('test-only-device', 'ipad')
            self.assertTrue(any(c.args == ('bash', 'scripts/test-explore-sheet-ios.sh', 'test-only-device')
                                for c in invocations.call_args_list))
            self.assertEqual(invocations.call_args_list[-1].args, ('xcrun', 'simctl', 'delete', 'test-only-device'))
            for call in invocations.call_args_list:
                self.assertNotIn('newer-ipad', call.args)
                self.assertNotIn('existing-ipad', call.args)
            self.assertIsNone(sim.ATTEMPT_DEADLINE)

    def test_newest_installed_family_and_missing_runtime(self):
        self.assertTrue(sim.select_device(self.devices(), 'ipad')[0].endswith('iOS-27-2'))
        with self.assertRaisesRegex(RuntimeError, 'does not download'):
            sim.select_device({}, 'iphone')

    def test_prefers_pro_ipad_on_same_newest_runtime(self):
        devices = self.devices()
        devices['com.apple.CoreSimulator.SimRuntime.iOS-27-2'].append(
            {'name': 'iPad Air', 'isAvailable': True, 'deviceTypeIdentifier': 'air-type'})
        runtime, device = sim.select_device(devices, 'ipad')
        self.assertTrue(runtime.endswith('iOS-27-2'))
        self.assertEqual(device['deviceTypeIdentifier'], 'ipad-type')

    def test_avoids_large_ipad_on_memory_limited_runner(self):
        devices = {'com.apple.CoreSimulator.SimRuntime.iOS-27-0': [
            {'name': 'iPad Air 13-inch', 'isAvailable': True},
            {'name': 'iPad (A16)', 'isAvailable': True},
            {'name': 'iPad Air 11-inch', 'isAvailable': True}]}
        self.assertNotIn('13-inch', sim.select_device(devices, 'ipad')[1]['name'])

    def test_full_capture_retries_once_and_removes_failed_frame(self):
        calls = []
        with tempfile.TemporaryDirectory() as folder:
            image = Path(folder) / 'ipad.png'
            def attempt(devices, family):
                calls.append((devices, family))
                if len(calls) == 1:
                    image.write_bytes(b'partial frame')
                    raise subprocess.TimeoutExpired('install', 60)
                self.assertFalse(image.exists())
                image.write_bytes(b'fresh frame')
            with patch.object(sim, 'ARTIFACTS', Path(folder)), patch.object(sim, 'capture_once', side_effect=attempt):
                sim.capture(self.devices(), 'ipad')
            self.assertEqual(len(calls), 2)
            self.assertIn('fresh', (Path(folder) / 'ipad-screenshot.json').read_text())

    def test_second_capture_failure_remains_fatal_for_fallback_step(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(sim, 'ARTIFACTS', Path(folder)), patch.object(sim, 'capture_once', side_effect=subprocess.TimeoutExpired('install', 60)) as attempts:
            with self.assertRaises(subprocess.TimeoutExpired):
                sim.capture(self.devices(), 'ipad')
            self.assertEqual(attempts.call_count, 2)
            self.assertFalse((Path(folder) / 'ipad.png').exists())

    def test_install_has_short_bounded_timeouts_and_opens_ui_before_readiness(self):
        calls = []
        with patch.object(sim, 'run', side_effect=lambda *args, **kw: calls.append((args, kw))), patch.object(sim, 'open_simulator', side_effect=lambda udid: calls.append(('UI', udid))), patch.object(sim, 'simulator_app', return_value=None):
            sim.boot_and_install('owned-device', 'ipad')
        self.assertEqual(calls[1], ('UI', 'owned-device'))
        self.assertEqual(calls[2][1]['timeout'], 30)
        self.assertEqual(calls[3][1]['timeout'], 90)

    def test_system_boot_readiness_timeout_still_tests_actual_install(self):
        def command(*args, **kwargs):
            if args[2] == 'bootstatus': raise subprocess.TimeoutExpired(args, 90)
            return ''
        with patch.object(sim, 'run', side_effect=command) as commands, patch.object(sim, 'simulator_app', return_value=None), patch.object(sim, 'open_simulator'):
            sim.boot_and_install('owned-device', 'ipad')
            self.assertEqual(commands.call_args_list[-1].args[2], 'install')

    def test_install_timeout_keeps_the_owned_simulator_and_retry_is_bounded(self):
        for timeouts in (1, 2):
            commands = []
            def command(*args, **kwargs):
                if 'install' in args:
                    self.assertIn('owned-device', args)
                    self.assertLessEqual(kwargs['timeout'], 95)
                    commands.append(args[1])
                    if len(commands) <= timeouts:
                        raise subprocess.TimeoutExpired(args, 90)
                return ''
            with self.subTest(timeouts=timeouts), patch.object(sim, 'run', side_effect=command), \
                    patch.object(sim, 'simulator_app', return_value=None), patch.object(sim,'append_log'), \
                    patch.dict(sim.os.environ, {'VELUNIVO_CAPTURE_HEADLESS':'1','VELUNIVO_CAPTURE_INSTALLER':'simctl'}):
                sim.boot_and_install('owned-device', 'ipad')
                self.assertEqual(commands, ['simctl', 'simctl'] + (['devicectl'] if timeouts==2 else []))

    def test_install_rejection_is_not_treated_as_a_timeout(self):
        def command(*args, **kwargs):
            if 'install' in args:
                raise subprocess.CalledProcessError(1, args, 'Invalid application')
        with patch.object(sim, 'run', side_effect=command) as invocations, \
                patch.object(sim, 'simulator_app', return_value=None), \
                patch.dict(sim.os.environ, {'VELUNIVO_CAPTURE_HEADLESS':'1','VELUNIVO_CAPTURE_INSTALLER':'simctl'}):
            with self.assertRaises(subprocess.CalledProcessError):
                sim.boot_and_install('owned-device', 'ipad')
            self.assertEqual([x.args[1] for x in invocations.call_args_list if 'install' in x.args], ['simctl'])

    def test_shutdown_template_is_never_cloned(self):
        devices = self.devices()
        template = devices['com.apple.CoreSimulator.SimRuntime.iOS-27-2'][1]
        template['state'] = 'Shutdown'
        calls = []
        def command(*args, **kwargs):
            calls.append(args)
            if args[2] == 'create': return 'owned-fresh'
            if args[2] == 'launch': return 'app.velunivo.mobile: 1234'
            return ''
        with tempfile.TemporaryDirectory() as folder, patch.object(sim, 'ARTIFACTS', Path(folder)), patch.object(sim, 'run', side_effect=command), patch.object(sim, 'boot_and_install'), patch.object(sim,'screenshot_text',return_value=['Your ride']), patch.object(sim, 'diagnostics'), patch.object(sim.time, 'sleep'), patch.object(sim.os, 'kill'):
            sim.capture_once(devices, 'iphone')
        self.assertFalse(any(c[2] == 'clone' for c in calls))
        self.assertTrue(any(c[2] == 'create' for c in calls))
        self.assertEqual(calls[-2:], [('xcrun', 'simctl', 'shutdown', 'owned-fresh'), ('xcrun', 'simctl', 'delete', 'owned-fresh')])

    def test_process_exit_blocks_screenshot_and_cleans_only_fresh_device(self):
        calls = []
        def command(*args, **kwargs):
            calls.append(args)
            if args[2] == 'create': return 'owned-device'
            if args[2] == 'launch': return 'app.velunivo.mobile: 1234'
            return ''
        with tempfile.TemporaryDirectory() as folder, patch.object(sim, 'ARTIFACTS', Path(folder)), patch.object(sim, 'open_simulator'), patch.object(sim, 'simulator_app', return_value=None), patch.object(sim, 'run', side_effect=command), patch.object(sim, 'diagnostics'), patch.object(sim, 'landscape'), patch.object(sim, 'verify_landscape'), patch.object(sim,'screenshot_text',return_value=['Your ride']), patch.object(sim.time, 'sleep'), patch.object(sim.os, 'kill', side_effect=ProcessLookupError):
            with self.assertRaises(ProcessLookupError):
                sim.capture_once(self.devices(), 'ipad')
        self.assertNotIn('io', [c[2] for c in calls])
        self.assertEqual(calls[-2:], [('xcrun', 'simctl', 'shutdown', 'owned-device'), ('xcrun', 'simctl', 'delete', 'owned-device')])

    def test_cosmetic_status_bar_failure_does_not_restart_capture(self):
        def command(*args, **kwargs):
            if args[2] == 'create': return 'owned-device'
            if args[2] == 'status_bar': raise subprocess.TimeoutExpired(args, 10)
            if args[2] == 'launch': return 'app.velunivo.mobile: 1234'
            return ''
        with tempfile.TemporaryDirectory() as folder, patch.object(sim, 'ARTIFACTS', Path(folder)), patch.object(sim, 'run', side_effect=command) as commands, patch.object(sim, 'boot_and_install'), patch.object(sim,'screenshot_text',return_value=['Your ride']), patch.object(sim, 'diagnostics'), patch.object(sim.time, 'sleep'), patch.object(sim.os, 'kill'):
            sim.capture_once(self.devices(), 'iphone')
            self.assertTrue(any(c.args[2] == 'io' for c in commands.call_args_list))

    def test_success_requires_survival_before_and_after_screenshot(self):
        def command(*args, **kwargs):
            if args[2] == 'create': return 'owned-device'
            if args[2] == 'launch': return 'app.velunivo.mobile: 1234'
            return ''
        with tempfile.TemporaryDirectory() as folder, patch.object(sim, 'ARTIFACTS', Path(folder)), patch.object(sim, 'open_simulator'), patch.object(sim, 'simulator_app', return_value=None), patch.object(sim, 'run', side_effect=command) as commands, patch.object(sim, 'diagnostics'), patch.object(sim, 'landscape'), patch.object(sim, 'verify_landscape'), patch.object(sim,'screenshot_text',return_value=['Your ride']), patch.object(sim.time, 'sleep'), patch.object(sim.os, 'kill') as survival:
            sim.capture_once(self.devices(), 'iphone')
            self.assertEqual(survival.call_args_list, [unittest.mock.call(1234, 0), unittest.mock.call(1234, 0)])
            self.assertTrue(any(c.args[2] == 'io' for c in commands.call_args_list))
            calls = [c.args for c in commands.call_args_list]
            self.assertIn(('xcrun', 'simctl', 'privacy', 'owned-device', 'grant', 'location', sim.BUNDLE), calls)
            self.assertIn(('xcrun', 'simctl', 'location', 'owned-device', 'set', '45.4642,9.1900'), calls)


class ProcessTimeoutTests(unittest.TestCase):
    def test_timeout_kills_child_that_inherits_stdout(self):
        started = time.monotonic()
        code = 'import subprocess,sys,time; subprocess.Popen([sys.executable,"-c","import time; time.sleep(20)"]); time.sleep(20)'
        with self.assertRaises(subprocess.TimeoutExpired):
            sim.run(sys.executable, '-c', code, timeout=.2)
        self.assertLess(time.monotonic() - started, 3)


if __name__ == '__main__':
    unittest.main()

class ScreenshotPageValidationTests(unittest.TestCase):
    def test_open_url_dialog_and_wrong_pages_are_never_a_verified_gallery(self):
        with self.assertRaisesRegex(RuntimeError,'Open URL dialog'):
            sim.verify_screen_text(['Velunivo','Open in “Velunivo”?','Open'],'library')
        with self.assertRaisesRegex(RuntimeError,'Library header'):
            sim.verify_screen_text(['Velunivo','Your ride']+['Map label']*10+['Library'],'library')
        sim.verify_screen_text(['9:41','Library','Saved Places'],'library')
        sim.verify_screen_text(['9:41','Vehicles','Sharing E-Scooter'],'vehicles')
        sim.verify_screen_text(['9:41','Simulation','Stop ride'],'navigation')

class SimulatorAPIFallbackTests(unittest.TestCase):
    def test_supported_command_that_rejects_simulator_falls_back_to_real_rotation(self):
        import plistlib
        with tempfile.TemporaryDirectory() as temp:
            app=Path(temp)/'Simulator.app';(app/'Contents').mkdir(parents=True)
            (app/'Contents/Info.plist').write_bytes(plistlib.dumps({'CFBundleIdentifier':'com.apple.iphonesimulator'}))
            calls=[]
            def command(*args,**kwargs):
                calls.append(args)
                if args[1]=='devicectl':raise subprocess.CalledProcessError(1,args,'Device not supported')
                return ''
            with patch.object(sim,'orientation_supported',return_value=True),patch.object(sim,'simulator_app',return_value=app),patch.object(sim,'open_simulator',return_value=True),patch.object(sim,'run',side_effect=command),patch.object(sim.time,'sleep'):
                sim.landscape('owned-device')
            self.assertTrue(any(c[0]=='osascript' and 'key code 123' in c[-1] for c in calls))

    def test_rejected_device_payload_uses_simctl_for_each_actual_screen(self):
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp);(folder/'iphone.png').write_bytes(b'image')
            calls=[]
            def command(*args,**kwargs):
                calls.append(args)
                if args[1]=='devicectl':raise subprocess.CalledProcessError(1,args,'Device not supported')
                return ''
            with patch.object(sim,'ARTIFACTS',folder),patch.object(sim,'orientation_supported',return_value=True),patch.object(sim,'run',side_effect=command),patch.object(sim,'dismiss_owned_url_prompt'),patch.object(sim,'screenshot_text',return_value=['Library','Vehicles','Simulation']),patch.object(sim.time,'sleep'),patch.object(sim.os,'kill'):
                self.assertEqual(sim.capture_gallery('owned-device','iphone',123),['explore','library','vehicles','navigation'])
            self.assertEqual(len([c for c in calls if c[1:3]==('simctl','openurl')]),3)

class IdempotentOrientationTests(unittest.TestCase):
    def test_already_landscape_frame_never_rotates_again(self):
        with patch.object(sim,'device_is_landscape',return_value=True),patch.object(sim,'run') as run:
            sim.landscape('owned-device')
            run.assert_not_called()

class CommandOutputTests(unittest.TestCase):
    def test_framework_warnings_do_not_corrupt_container_paths(self):
        import sys
        value=sim.run(sys.executable,'-c',"import sys;sys.stderr.write('Framework warning\\n');print('/tmp/owned-container')")
        self.assertEqual(value,'/tmp/owned-container')

class CaptureOrientationTests(unittest.TestCase):
    def test_landscape_lock_only_modifies_the_simulator_qa_metadata(self):
        import plistlib
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);app=root/'Velunivo-simulator.app';app.mkdir();info=app/'Info.plist'
            info.write_bytes(plistlib.dumps({'VelunivoCaptureFixtures':True,'CFBundleShortVersionString':'2.4.1'}))
            with patch.object(sim,'ARTIFACTS',root),patch.object(sim,'run') as commands:
                sim.configure_ipad_capture_orientation()
                value=plistlib.loads(info.read_bytes())
                self.assertEqual(value['EXDefaultScreenOrientationMask'],'UIInterfaceOrientationMaskLandscapeLeft')
                self.assertEqual(value['CFBundleShortVersionString'],'2.4.1')
                self.assertTrue(value['UIRequiresFullScreen'])
                commands.assert_not_called()
            info.write_bytes(plistlib.dumps({'CFBundleShortVersionString':'2.4.1'}))
            with patch.object(sim,'ARTIFACTS',root),self.assertRaises(RuntimeError):sim.configure_ipad_capture_orientation()

class GalleryContainerTests(unittest.TestCase):
    def test_owned_device_registration_can_resolve_container_without_xpc(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);folder=root/'Library/Developer/CoreSimulator/Devices/qa-device/data/Containers/Data/Application/app-container';folder.mkdir(parents=True)
            import plistlib
            (folder/'.com.apple.mobile_container_manager.metadata.plist').write_bytes(plistlib.dumps({'MCMMetadataIdentifier':sim.BUNDLE}))
            with patch.object(sim.Path,'home',return_value=root),patch.object(sim,'run') as run:
                self.assertEqual(sim.gallery_container('qa-device'),folder)
                run.assert_not_called()
