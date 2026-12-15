package com.rudysoobran.nanoscope;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.BluetoothStatusCodes;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.hoho.android.usbserial.driver.UsbSerialDriver;
import com.hoho.android.usbserial.driver.UsbSerialPort;
import com.hoho.android.usbserial.driver.UsbSerialProber;

import org.json.JSONObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class AndroidHardwareBridge {
    private static final String USB_PERMISSION_ACTION =
        "com.rudysoobran.nanoscope.USB_PERMISSION";
    private static final int REQUEST_BLUETOOTH_PERMISSIONS = 4101;
    private static final UUID CLIENT_CHARACTERISTIC_CONFIG =
        UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private final Activity activity;
    private final WebView webView;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final UsbManager usbManager;
    private final BluetoothAdapter bluetoothAdapter;

    private volatile UsbSerialPort usbPort;
    private UsbDeviceConnection usbConnection;
    private ExecutorService usbReader;
    private ExecutorService usbWriter;
    private String usbRequestId;
    private UsbSerialDriver pendingUsbDriver;

    private BluetoothLeScanner bluetoothScanner;
    private ScanCallback scanCallback;
    private final Map<String, BluetoothDevice> discoveredDevices = new LinkedHashMap<>();
    private String bluetoothRequestId;
    private String bluetoothProfile;
    private String customServiceUuid;
    private String customTxUuid;
    private String customRxUuid;
    private BluetoothGatt bluetoothGatt;
    private BluetoothGattCharacteristic notifyCharacteristic;
    private BluetoothGattCharacteristic writeCharacteristic;
    private String activeServiceLabel;
    private boolean bluetoothConnectedEventSent;
    private Runnable bluetoothScanTimeout;

    private final BroadcastReceiver usbReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String action = intent.getAction();
            if (USB_PERMISSION_ACTION.equals(action)) {
                boolean granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false);
                UsbDevice device = getUsbDevice(intent, UsbManager.EXTRA_DEVICE);
                if (!granted || pendingUsbDriver == null || device == null) {
                    dispatchConnectionError("usb", usbRequestId,
                        granted ? "USB device selection was cancelled." : "USB permission was denied.");
                    pendingUsbDriver = null;
                    return;
                }
                openUsb(pendingUsbDriver);
            } else if (UsbManager.ACTION_USB_DEVICE_DETACHED.equals(action)) {
                UsbDevice detached = getUsbDevice(intent, UsbManager.EXTRA_DEVICE);
                UsbSerialPort port = usbPort;
                if (detached != null && port != null
                    && port.getDriver().getDevice().getDeviceId() == detached.getDeviceId()) {
                    closeUsb(true, "USB device disconnected.");
                }
            }
        }
    };

    public AndroidHardwareBridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        usbManager = (UsbManager) activity.getSystemService(Context.USB_SERVICE);
        BluetoothManager bluetoothManager =
            (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
        bluetoothAdapter = bluetoothManager == null ? null : bluetoothManager.getAdapter();

        IntentFilter filter = new IntentFilter(USB_PERMISSION_ACTION);
        filter.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            activity.registerReceiver(usbReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            activity.registerReceiver(usbReceiver, filter);
        }
    }

    @JavascriptInterface
    public boolean isUsbSupported() {
        return activity.getPackageManager().hasSystemFeature(PackageManager.FEATURE_USB_HOST);
    }

    @JavascriptInterface
    public boolean isBluetoothSupported() {
        return bluetoothAdapter != null
            && activity.getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE);
    }

    @JavascriptInterface
    public void requestUsb(int baudRate, String requestId) {
        usbRequestId = requestId;
        activity.runOnUiThread(() -> showUsbDevicePicker(baudRate, requestId));
    }

    @JavascriptInterface
    public boolean writeUsb(String encodedBytes) {
        UsbSerialPort port = usbPort;
        ExecutorService writer = usbWriter;
        if (port == null || writer == null) return false;
        final byte[] bytes;
        try {
            bytes = Base64.decode(encodedBytes, Base64.NO_WRAP);
        } catch (IllegalArgumentException ex) {
            dispatchDisconnect("usb", "Invalid USB command data.");
            return false;
        }
        try {
            writer.execute(() -> {
                try {
                    if (usbPort == port) port.write(bytes, 1000);
                } catch (IOException ex) {
                    closeUsb(true, "USB write failed: " + ex.getMessage());
                }
            });
            return true;
        } catch (RuntimeException ex) {
            return false;
        }
    }

    @JavascriptInterface
    public void disconnectUsb() {
        closeUsb(true, null);
    }

    @JavascriptInterface
    public void requestBluetooth(
        String profile,
        String serviceUuid,
        String txUuid,
        String rxUuid,
        String requestId
    ) {
        if (gatt != bluetoothGatt) return;
        bluetoothRequestId = requestId;
        bluetoothProfile = profile;
        customServiceUuid = serviceUuid;
        customTxUuid = txUuid;
        customRxUuid = rxUuid;
        activity.runOnUiThread(() -> {
            if (!hasBluetoothPermissions()) {
                String[] permissions;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    permissions = new String[] {
                        Manifest.permission.BLUETOOTH_SCAN,
                        Manifest.permission.BLUETOOTH_CONNECT
                    };
                } else {
                    permissions = new String[] { Manifest.permission.ACCESS_FINE_LOCATION };
                }
                activity.requestPermissions(permissions, REQUEST_BLUETOOTH_PERMISSIONS);
            } else {
                startBluetoothScan(requestId);
            }
        });
    }

    @JavascriptInterface
    public boolean writeBluetooth(String encodedBytes) {
        BluetoothGatt gatt = bluetoothGatt;
        BluetoothGattCharacteristic characteristic = writeCharacteristic;
        if (gatt == null || characteristic == null) return false;
        final byte[] bytes;
        try {
            bytes = Base64.decode(encodedBytes, Base64.NO_WRAP);
        } catch (IllegalArgumentException ex) {
            dispatchDisconnect("bluetooth", "Invalid Bluetooth command data.");
            return false;
        }
        try {
            int properties = characteristic.getProperties();
            int writeType = (properties & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
                ? BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
                : BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                return gatt.writeCharacteristic(characteristic, bytes, writeType)
                    == BluetoothStatusCodes.SUCCESS;
            }
            characteristic.setWriteType(writeType);
            characteristic.setValue(bytes);
            return gatt.writeCharacteristic(characteristic);
        } catch (SecurityException ex) {
            dispatchDisconnect("bluetooth", "Bluetooth permission was revoked.");
            return false;
        }
    }

    @JavascriptInterface
    public void disconnectBluetooth() {
        closeBluetooth(true);
    }

    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode != REQUEST_BLUETOOTH_PERMISSIONS) return;
        boolean granted = grantResults.length > 0;
        for (int result : grantResults) granted &= result == PackageManager.PERMISSION_GRANTED;
        if (!granted) {
            dispatchConnectionError("bluetooth", bluetoothRequestId,
                "Bluetooth permissions are required to scan and connect.");
            return;
        }
        startBluetoothScan(bluetoothRequestId);
    }

    public void close() {
        closeUsb(false, null);
        closeBluetooth(false);
        try {
            activity.unregisterReceiver(usbReceiver);
        } catch (IllegalArgumentException ignored) {
        }
    }

    private void showUsbDevicePicker(int baudRate, String requestId) {
        if (!isUsbSupported()) {
            dispatchConnectionError("usb", requestId, "This Android device does not support USB host mode.");
            return;
        }
        List<UsbSerialDriver> drivers = UsbSerialProber.getDefaultProber().findAllDrivers(usbManager);
        if (drivers.isEmpty()) {
            dispatchConnectionError("usb", requestId,
                "No supported USB serial adapter found. Connect a data-capable USB-C OTG cable and try again.");
            return;
        }
        usbRequestId = requestId;
        List<String> labels = new ArrayList<>();
        for (UsbSerialDriver driver : drivers) {
            UsbDevice device = driver.getDevice();
            String name = device.getProductName();
            if (name == null || name.trim().isEmpty()) name = "USB serial adapter";
            labels.add(name + " · " + String.format("%04X:%04X",
                device.getVendorId(), device.getProductId()));
        }
        new AlertDialog.Builder(activity)
            .setTitle("Select USB serial device")
            .setItems(labels.toArray(new String[0]), (dialog, which) -> {
                pendingUsbDriver = drivers.get(which);
                requestUsbPermission(baudRate);
            })
            .setOnCancelListener(dialog ->
                dispatchConnectionError("usb", requestId, "USB selection cancelled."))
            .show();
    }

    private void requestUsbPermission(int baudRate) {
        UsbSerialDriver driver = pendingUsbDriver;
        if (driver == null) {
            dispatchConnectionError("usb", usbRequestId, "No USB serial device was selected.");
            return;
        }
        if (usbManager.hasPermission(driver.getDevice())) {
            openUsb(driver, baudRate);
            return;
        }
        usbPendingBaudRate = baudRate;
        Intent intent = new Intent(USB_PERMISSION_ACTION).setPackage(activity.getPackageName());
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags |= PendingIntent.FLAG_MUTABLE;
        PendingIntent permissionIntent = PendingIntent.getBroadcast(activity, 0, intent, flags);
        usbManager.requestPermission(driver.getDevice(), permissionIntent);
    }

    private int usbPendingBaudRate = 115200;

    private void openUsb(UsbSerialDriver driver) {
        openUsb(driver, usbPendingBaudRate);
    }

    private void openUsb(UsbSerialDriver driver, int baudRate) {
        UsbSerialPort port = null;
        UsbDeviceConnection connection = null;
        try {
            connection = usbManager.openDevice(driver.getDevice());
            if (connection == null) throw new IOException("Android could not open the USB device.");
            if (driver.getPorts().isEmpty()) throw new IOException("No serial port was found on this USB device.");
            port = driver.getPorts().get(0);
            port.open(connection);
            port.setParameters(baudRate, UsbSerialPort.DATABITS_8,
                UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE);
            try {
                port.setDTR(true);
                port.setRTS(true);
            } catch (IOException ignored) {
            }

            closeUsb(false, null);
            usbPort = port;
            usbConnection = connection;
            pendingUsbDriver = null;
            usbReader = Executors.newSingleThreadExecutor();
            usbWriter = Executors.newSingleThreadExecutor();
            final UsbSerialPort activePort = port;
            final UsbDeviceConnection activeConnection = connection;
            final String deviceName = driver.getDevice().getProductName() == null
                ? "USB serial device" : driver.getDevice().getProductName();
            usbReader.execute(() -> readUsb(activePort, activeConnection));
            dispatchConnectionSuccess("usb", usbRequestId, deviceName, null);
        } catch (Exception ex) {
            if (port != null) {
                try {
                    port.close();
                } catch (IOException ignored) {
                }
            }
            if (connection != null) connection.close();
            pendingUsbDriver = null;
            dispatchConnectionError("usb", usbRequestId,
                "Could not open USB serial device: " + safeMessage(ex));
        }
    }

    private void readUsb(UsbSerialPort port, UsbDeviceConnection connection) {
        byte[] buffer = new byte[4096];
        try {
            while (usbPort == port && !Thread.currentThread().isInterrupted()) {
                int count = port.read(buffer, 1000);
                if (count > 0) {
                    byte[] data = new byte[count];
                    System.arraycopy(buffer, 0, data, 0, count);
                    dispatchData("usb", data);
                }
            }
        } catch (IOException ex) {
            if (usbPort == port) closeUsb(true, "USB read failed: " + safeMessage(ex));
        } finally {
            if (usbPort != port) connection.close();
        }
    }

    private synchronized void closeUsb(boolean notify, String message) {
        UsbSerialPort port = usbPort;
        UsbDeviceConnection connection = usbConnection;
        ExecutorService reader = usbReader;
        ExecutorService writer = usbWriter;
        usbPort = null;
        usbConnection = null;
        usbReader = null;
        usbWriter = null;
        if (reader != null) reader.shutdownNow();
        if (writer != null) writer.shutdownNow();
        if (port != null) {
            try {
                port.close();
            } catch (IOException ignored) {
            }
        }
        if (connection != null) connection.close();
        if (notify && port != null) dispatchDisconnect("usb", message);
    }

    private boolean hasBluetoothPermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return activity.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN)
                    == PackageManager.PERMISSION_GRANTED
                && activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
    }

    private void startBluetoothScan(String requestId) {
        if (bluetoothAdapter == null) {
            dispatchConnectionError("bluetooth", requestId, "Bluetooth LE is not available on this device.");
            return;
        }
        try {
            if (!bluetoothAdapter.isEnabled()) {
                dispatchConnectionError("bluetooth", requestId, "Turn on Bluetooth and try again.");
                return;
            }
            bluetoothScanner = bluetoothAdapter.getBluetoothLeScanner();
            if (bluetoothScanner == null) {
                dispatchConnectionError("bluetooth", requestId, "Bluetooth LE scanning is unavailable.");
                return;
            }
            bluetoothRequestId = requestId;
            discoveredDevices.clear();
            scanCallback = new ScanCallback() {
                @Override
                public void onScanResult(int callbackType, ScanResult result) {
                    BluetoothDevice device = result.getDevice();
                    if (device != null) discoveredDevices.put(device.getAddress(), device);
                }

                @Override
                public void onScanFailed(int errorCode) {
                    stopBluetoothScan();
                    dispatchConnectionError("bluetooth", bluetoothRequestId,
                        "Bluetooth scan failed (" + errorCode + ").");
                }
            };
            bluetoothScanner.startScan(scanCallback);
            bluetoothScanTimeout = this::showBluetoothDevicePicker;
            mainHandler.postDelayed(bluetoothScanTimeout, 8000);
        } catch (SecurityException ex) {
            dispatchConnectionError("bluetooth", requestId, "Bluetooth scan permission was denied.");
        } catch (RuntimeException ex) {
            dispatchConnectionError("bluetooth", requestId, "Could not start Bluetooth scan: " + safeMessage(ex));
        }
    }

    private void showBluetoothDevicePicker() {
        stopBluetoothScan();
        List<BluetoothDevice> devices = new ArrayList<>(discoveredDevices.values());
        String requestId = bluetoothRequestId;
        if (devices.isEmpty()) {
            dispatchConnectionError("bluetooth", requestId,
                "No Bluetooth LE devices found. Enable the Nano BLE module and try again.");
            return;
        }
        List<String> labels = new ArrayList<>();
        for (BluetoothDevice device : devices) {
            String name;
            try {
                name = device.getName();
            } catch (SecurityException ex) {
                name = null;
            }
            if (name == null || name.trim().isEmpty()) name = device.getAddress();
            labels.add(name);
        }
        new AlertDialog.Builder(activity)
            .setTitle("Select Bluetooth LE device")
            .setItems(labels.toArray(new String[0]), (dialog, which) -> connectBluetooth(devices.get(which)))
            .setOnCancelListener(dialog ->
                dispatchConnectionError("bluetooth", requestId, "Bluetooth selection cancelled."))
            .show();
    }

    private void stopBluetoothScan() {
        if (bluetoothScanTimeout != null) {
            mainHandler.removeCallbacks(bluetoothScanTimeout);
            bluetoothScanTimeout = null;
        }
        if (bluetoothScanner != null && scanCallback != null) {
            try {
                bluetoothScanner.stopScan(scanCallback);
            } catch (SecurityException ignored) {
            }
        }
        scanCallback = null;
        bluetoothScanner = null;
    }

    private void connectBluetooth(BluetoothDevice device) {
        try {
            if (bluetoothGatt != null) closeBluetooth(false);
            bluetoothConnectedEventSent = false;
            bluetoothGatt = device.connectGatt(activity, false, gattCallback, BluetoothDevice.TRANSPORT_LE);
            if (bluetoothGatt == null) {
                dispatchConnectionError("bluetooth", bluetoothRequestId, "Could not connect to the selected device.");
            }
        } catch (SecurityException ex) {
            dispatchConnectionError("bluetooth", bluetoothRequestId, "Bluetooth connection permission was denied.");
        } catch (RuntimeException ex) {
            dispatchConnectionError("bluetooth", bluetoothRequestId, "Bluetooth connection failed: " + safeMessage(ex));
        }
    }

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @Override
        public void onConnectionStateChange(BluetoothGatt gatt, int status, int newState) {
            if (gatt != bluetoothGatt) return;
            if (status != BluetoothGatt.GATT_SUCCESS) {
                if (!bluetoothConnectedEventSent) {
                    failBluetoothConnection("Bluetooth connection failed (status " + status + ").");
                } else {
                    dispatchDisconnect("bluetooth", "Bluetooth connection was interrupted.");
                }
                closeBluetooth(false);
                return;
            }
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                try {
                    if (!gatt.discoverServices()) {
                        failBluetoothConnection("Could not discover Bluetooth services.");
                    }
                } catch (SecurityException ex) {
                    failBluetoothConnection("Bluetooth permission was denied while discovering services.");
                }
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                boolean wasConnected = bluetoothConnectedEventSent;
                closeBluetooth(false);
                if (wasConnected) dispatchDisconnect("bluetooth", "Bluetooth device disconnected.");
                else dispatchConnectionError("bluetooth", bluetoothRequestId, "Bluetooth device disconnected.");
            }
        }

        @Override
        public void onServicesDiscovered(BluetoothGatt gatt, int status) {
            if (gatt != bluetoothGatt) return;
            if (status != BluetoothGatt.GATT_SUCCESS) {
                failBluetoothConnection("Bluetooth service discovery failed (status " + status + ").");
                return;
            }
            selectBluetoothCharacteristics(gatt);
        }

        @Override
        public void onDescriptorWrite(
            BluetoothGatt gatt,
            BluetoothGattDescriptor descriptor,
            int status
        ) {
            if (gatt != bluetoothGatt) return;
            if (status != BluetoothGatt.GATT_SUCCESS) {
                failBluetoothConnection("Could not enable Bluetooth notifications.");
                return;
            }
            dispatchBluetoothConnected(gatt);
        }

        @Override
        public void onCharacteristicChanged(
            BluetoothGatt gatt,
            BluetoothGattCharacteristic characteristic,
            byte[] value
        ) {
            if (gatt != bluetoothGatt) return;
            dispatchData("bluetooth", value);
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onCharacteristicChanged(
            BluetoothGatt gatt,
            BluetoothGattCharacteristic characteristic
        ) {
            if (gatt != bluetoothGatt) return;
            byte[] value = characteristic.getValue();
            if (value != null) dispatchData("bluetooth", value);
        }
    };

    private void selectBluetoothCharacteristics(BluetoothGatt gatt) {
        BluetoothGattCharacteristic notify = null;
        BluetoothGattCharacteristic write = null;
        String label = null;
        List<BleProfile> profiles = profilesForSelection();

        for (BleProfile profile : profiles) {
            BluetoothGattService service = gatt.getService(UUID.fromString(profile.service));
            if (service == null) continue;
            BluetoothGattCharacteristic candidateNotify =
                service.getCharacteristic(UUID.fromString(profile.tx));
            BluetoothGattCharacteristic candidateWrite =
                service.getCharacteristic(UUID.fromString(profile.rx));
            if (isNotifiable(candidateNotify) && isWritable(candidateWrite)) {
                notify = candidateNotify;
                write = candidateWrite;
                label = profile.label;
                break;
            }
        }

        if (notify == null && !"custom".equals(bluetoothProfile)) {
            for (BluetoothGattService service : gatt.getServices()) {
                BluetoothGattCharacteristic serviceNotify = null;
                BluetoothGattCharacteristic serviceWrite = null;
                for (BluetoothGattCharacteristic characteristic : service.getCharacteristics()) {
                    if (serviceNotify == null && isNotifiable(characteristic)) serviceNotify = characteristic;
                    if (serviceWrite == null && isWritable(characteristic)) serviceWrite = characteristic;
                }
                if (serviceNotify != null && serviceWrite != null) {
                    notify = serviceNotify;
                    write = serviceWrite;
                    label = "GATT " + service.getUuid().toString().substring(0, 8);
                    break;
                }
            }
        }

        if (notify == null || write == null) {
            failBluetoothConnection("No compatible BLE UART notify/write characteristics were found.");
            return;
        }
        notifyCharacteristic = notify;
        writeCharacteristic = write;
        activeServiceLabel = label == null ? "BLE UART" : label;
        enableBluetoothNotifications(gatt, notify);
    }

    private List<BleProfile> profilesForSelection() {
        List<BleProfile> profiles = new ArrayList<>();
        if ("custom".equals(bluetoothProfile)) {
            try {
                UUID.fromString(customServiceUuid);
                UUID.fromString(customTxUuid);
                UUID.fromString(customRxUuid);
                profiles.add(new BleProfile("Custom GATT", customServiceUuid, customTxUuid, customRxUuid));
            } catch (IllegalArgumentException ex) {
                dispatchConnectionError("bluetooth", bluetoothRequestId,
                    "Custom Bluetooth service and characteristic UUIDs must be valid.");
            }
            return profiles;
        }
        BleProfile nus = new BleProfile("Nordic UART (NUS)",
            "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
            "6e400003-b5a3-f393-e0a9-e50e24dcca9e",
            "6e400002-b5a3-f393-e0a9-e50e24dcca9e");
        BleProfile hm10 = new BleProfile("HM-10 / JDY / CC2541",
            "0000ffe0-0000-1000-8000-00805f9b34fb",
            "0000ffe1-0000-1000-8000-00805f9b34fb",
            "0000ffe1-0000-1000-8000-00805f9b34fb");
        BleProfile microchip = new BleProfile("Microchip Transparent UART",
            "49535343-fe7d-4ae5-8fa9-9fafd205e455",
            "49535343-1e4d-4bd9-ba61-23c647249616",
            "49535343-8841-43f4-a8d4-ecbe34729bb3");
        if ("nus".equals(bluetoothProfile)) {
            profiles.add(nus);
        } else if ("hm10".equals(bluetoothProfile)) {
            profiles.add(hm10);
        } else if ("microchip".equals(bluetoothProfile)) {
            profiles.add(microchip);
        } else {
            profiles.add(nus);
            profiles.add(hm10);
            profiles.add(microchip);
        }
        return profiles;
    }

    private boolean isNotifiable(BluetoothGattCharacteristic characteristic) {
        if (characteristic == null) return false;
        int properties = characteristic.getProperties();
        return (properties & (BluetoothGattCharacteristic.PROPERTY_NOTIFY
            | BluetoothGattCharacteristic.PROPERTY_INDICATE)) != 0;
    }

    private boolean isWritable(BluetoothGattCharacteristic characteristic) {
        if (characteristic == null) return false;
        int properties = characteristic.getProperties();
        return (properties & (BluetoothGattCharacteristic.PROPERTY_WRITE
            | BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE)) != 0;
    }

    private void enableBluetoothNotifications(
        BluetoothGatt gatt,
        BluetoothGattCharacteristic characteristic
    ) {
        try {
            if (!gatt.setCharacteristicNotification(characteristic, true)) {
                dispatchConnectionError("bluetooth", bluetoothRequestId,
                    "Could not subscribe to Bluetooth notifications.");
                return;
            }
            BluetoothGattDescriptor descriptor = characteristic.getDescriptor(CLIENT_CHARACTERISTIC_CONFIG);
            if (descriptor == null) {
                dispatchConnectionError("bluetooth", bluetoothRequestId,
                    "The BLE UART characteristic does not provide a notification descriptor.");
                return;
            }
            byte[] value = (characteristic.getProperties()
                & BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0
                ? BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
                : BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                int result = gatt.writeDescriptor(descriptor, value);
                if (result != BluetoothStatusCodes.SUCCESS) {
                    dispatchConnectionError("bluetooth", bluetoothRequestId,
                        "Could not enable Bluetooth notifications.");
                }
            } else {
                descriptor.setValue(value);
                if (!gatt.writeDescriptor(descriptor)) {
                    dispatchConnectionError("bluetooth", bluetoothRequestId,
                        "Could not enable Bluetooth notifications.");
                }
            }
        } catch (SecurityException ex) {
            dispatchConnectionError("bluetooth", bluetoothRequestId,
                "Bluetooth permission was denied while enabling notifications.");
        }
    }

    private void dispatchBluetoothConnected(BluetoothGatt gatt) {
        if (bluetoothConnectedEventSent) return;
        bluetoothConnectedEventSent = true;
        String name;
        try {
            name = gatt.getDevice().getName();
        } catch (SecurityException ex) {
            name = null;
        }
        if (name == null || name.trim().isEmpty()) name = gatt.getDevice().getAddress();
        dispatchConnectionSuccess("bluetooth", bluetoothRequestId, name, activeServiceLabel);
    }

    private void closeBluetooth(boolean notify) {
        stopBluetoothScan();
        BluetoothGatt gatt = bluetoothGatt;
        boolean wasConnected = bluetoothConnectedEventSent;
        bluetoothGatt = null;
        notifyCharacteristic = null;
        writeCharacteristic = null;
        bluetoothConnectedEventSent = false;
        if (gatt != null) {
            try {
                gatt.disconnect();
                gatt.close();
            } catch (SecurityException ignored) {
            }
        }
        if (notify && wasConnected) dispatchDisconnect("bluetooth", null);
    }

    private void failBluetoothConnection(String message) {
        dispatchConnectionError("bluetooth", bluetoothRequestId, message);
        closeBluetooth(false);
    }

    private void dispatchConnectionSuccess(
        String transport,
        String requestId,
        String deviceName,
        String serviceLabel
    ) {
        String detail = "{\"requestId\":" + JSONObject.quote(requestId)
            + ",\"deviceName\":" + JSONObject.quote(deviceName)
            + (serviceLabel == null ? "" : ",\"serviceLabel\":" + JSONObject.quote(serviceLabel))
            + "}";
        dispatch("nanoscope:" + transport + "-connected", detail);
    }

    private void dispatchConnectionError(String transport, String requestId, String message) {
        String detail = "{\"requestId\":" + JSONObject.quote(requestId == null ? "" : requestId)
            + ",\"message\":" + JSONObject.quote(message == null ? "Connection failed." : message)
            + "}";
        dispatch("nanoscope:" + transport + "-error", detail);
    }

    private void dispatchDisconnect(String transport, String message) {
        String detail = message == null ? "{}" : "{\"message\":" + JSONObject.quote(message) + "}";
        dispatch("nanoscope:" + transport + "-disconnected", detail);
    }

    private void dispatchData(String transport, byte[] bytes) {
        String encoded = Base64.encodeToString(bytes, Base64.NO_WRAP);
        dispatch("nanoscope:" + transport + "-data",
            "{\"base64\":" + JSONObject.quote(encoded) + "}");
    }

    private void dispatch(String eventName, String detail) {
        String script = "window.dispatchEvent(new CustomEvent("
            + JSONObject.quote(eventName) + ",{detail:" + detail + "}));";
        webView.post(() -> webView.evaluateJavascript(script, null));
    }

    private static String safeMessage(Exception exception) {
        String message = exception.getMessage();
        return message == null || message.trim().isEmpty()
            ? exception.getClass().getSimpleName() : message;
    }

    private static UsbDevice getUsbDevice(Intent intent, String extraName) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableExtra(extraName, UsbDevice.class);
        }
        return intent.getParcelableExtra(extraName);
    }

    private static final class BleProfile {
        final String label;
        final String service;
        final String tx;
        final String rx;

        BleProfile(String label, String service, String tx, String rx) {
            this.label = label;
            this.service = service;
            this.tx = tx;
            this.rx = rx;
        }
    }
}
