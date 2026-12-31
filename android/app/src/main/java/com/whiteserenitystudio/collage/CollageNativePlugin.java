package com.whiteserenitystudio.collage;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "CollageNative")
public class CollageNativePlugin extends Plugin {

    private static final Pattern NUM_TOKEN = Pattern.compile("(\\d+|\\D+)");
    private final Map<String, String> resolvedFullCache = new ConcurrentHashMap<>();

    private static int compareNaturally(String a, String b) {
        Matcher ma = NUM_TOKEN.matcher(a.toLowerCase(Locale.ROOT));
        Matcher mb = NUM_TOKEN.matcher(b.toLowerCase(Locale.ROOT));
        while (ma.find() && mb.find()) {
            String pa = ma.group();
            String pb = mb.group();
            if (Character.isDigit(pa.charAt(0)) && Character.isDigit(pb.charAt(0))) {
                try {
                    long na = Long.parseLong(pa);
                    long nb = Long.parseLong(pb);
                    if (na != nb) return Long.compare(na, nb);
                } catch (NumberFormatException ignored) {
                    int cmp = pa.compareTo(pb);
                    if (cmp != 0) return cmp;
                }
            } else {
                int cmp = pa.compareTo(pb);
                if (cmp != 0) return cmp;
            }
        }
        return a.compareToIgnoreCase(b);
    }

    private static boolean isSupportedImage(String name, String mime) {
        if (mime != null && mime.toLowerCase(Locale.ROOT).startsWith("image/")) {
            return true;
        }
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".jpg")
            || lower.endsWith(".jpeg")
            || lower.endsWith(".png")
            || lower.endsWith(".webp")
            || lower.endsWith(".avif")
            || lower.endsWith(".bmp");
    }

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "handlePickFolderResult");
    }

    @ActivityCallback
    private void handlePickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject empty = new JSObject();
            empty.put("name", "");
            empty.put("files", new JSArray());
            call.resolve(empty);
            return;
        }

        final Uri treeUri = result.getData().getData();
        if (treeUri == null) {
            call.reject("No folder selected");
            return;
        }

        new Thread(() -> {
            try {
                ContentResolver resolver = getContext().getContentResolver();
                String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
                String folderName = extractFolderDisplayName(resolver, treeUri, treeDocId);

                Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId);
                String[] projection = new String[] {
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE
                };

                List<String[]> found = new ArrayList<>();
                try (Cursor cursor = resolver.query(childrenUri, projection, null, null, null)) {
                    if (cursor != null) {
                        while (cursor.moveToNext()) {
                            String docId = cursor.getString(0);
                            String name = cursor.getString(1);
                            String mime = cursor.getString(2);
                            if (name != null && isSupportedImage(name, mime)) {
                                found.add(new String[] { docId, name });
                            }
                        }
                    }
                }

                Collections.sort(found, new Comparator<String[]>() {
                    @Override
                    public int compare(String[] o1, String[] o2) {
                        return compareNaturally(o1[1], o2[1]);
                    }
                });

                // Generate tiny ~320px JPEG thumbnails using hardware subsampling (fast + low RAM!)
                File thumbRoot = new File(getContext().getCacheDir(), "ws_thumbs/" + System.currentTimeMillis());
                if (!thumbRoot.exists()) {
                    thumbRoot.mkdirs();
                }

                JSArray outFiles = new JSArray();
                int idx = 0;

                for (String[] item : found) {
                    String docId = item[0];
                    String displayName = item[1];
                    Uri fileUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);

                    int origW = 0;
                    int origH = 0;
                    try (InputStream boundsIn = resolver.openInputStream(fileUri)) {
                        if (boundsIn == null) continue;
                        BitmapFactory.Options boundsOpts = new BitmapFactory.Options();
                        boundsOpts.inJustDecodeBounds = true;
                        BitmapFactory.decodeStream(boundsIn, null, boundsOpts);
                        origW = boundsOpts.outWidth;
                        origH = boundsOpts.outHeight;
                    } catch (Exception ignored) {
                        continue;
                    }

                    if (origW <= 0 || origH <= 0) continue;

                    int sampleSize = 1;
                    int maxSide = Math.max(origW, origH);
                    while (maxSide / (sampleSize * 2) >= 280) {
                        sampleSize *= 2;
                    }

                    Bitmap thumbBmp = null;
                    try (InputStream imgIn = resolver.openInputStream(fileUri)) {
                        if (imgIn == null) continue;
                        BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
                        decodeOpts.inSampleSize = sampleSize;
                        decodeOpts.inPreferredConfig = Bitmap.Config.RGB_565;
                        thumbBmp = BitmapFactory.decodeStream(imgIn, null, decodeOpts);
                    } catch (Exception ignored) {
                        continue;
                    }

                    if (thumbBmp == null) continue;

                    String safeName = (idx++) + "_" + displayName.replaceAll("[^a-zA-Z0-9._-]", "_") + ".jpg";
                    File thumbFile = new File(thumbRoot, safeName);
                    try (FileOutputStream fos = new FileOutputStream(thumbFile)) {
                        thumbBmp.compress(Bitmap.CompressFormat.JPEG, 74, fos);
                    } finally {
                        thumbBmp.recycle();
                    }

                    JSObject fileObj = new JSObject();
                    fileObj.put("name", displayName);
                    fileObj.put("thumbPath", thumbFile.getAbsolutePath());
                    fileObj.put("docUri", fileUri.toString());
                    fileObj.put("width", origW);
                    fileObj.put("height", origH);
                    outFiles.put(fileObj);
                }

                JSObject ret = new JSObject();
                ret.put("name", folderName);
                ret.put("files", outFiles);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("Failed to read folder: " + ex.getMessage(), ex);
            }
        }).start();
    }

    /**
     * Copies a single photo from SAF docUri to local cache ONLY when placed on canvas or exported.
     */
    @PluginMethod
    public void resolveFullImage(PluginCall call) {
        String docUriStr = call.getString("docUri", "");
        String name = call.getString("name", "photo.jpg");
        if (docUriStr == null || docUriStr.isEmpty()) {
            call.reject("Missing docUri");
            return;
        }

        String cached = resolvedFullCache.get(docUriStr);
        if (cached != null && new File(cached).exists()) {
            JSObject ret = new JSObject();
            ret.put("path", cached);
            call.resolve(ret);
            return;
        }

        new Thread(() -> {
            try {
                Uri uri = Uri.parse(docUriStr);
                File fullDir = new File(getContext().getCacheDir(), "ws_full");
                if (!fullDir.exists()) fullDir.mkdirs();

                String safeName = Math.abs(docUriStr.hashCode()) + "_" + name.replaceAll("[^a-zA-Z0-9._-]", "_");
                File outFile = new File(fullDir, safeName);

                byte[] buf = new byte[65536];
                try (InputStream in = getContext().getContentResolver().openInputStream(uri);
                     OutputStream out = new FileOutputStream(outFile)) {
                    if (in == null) {
                        call.reject("Cannot open image stream");
                        return;
                    }
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                    }
                }

                resolvedFullCache.put(docUriStr, outFile.getAbsolutePath());
                JSObject ret = new JSObject();
                ret.put("path", outFile.getAbsolutePath());
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("Resolve failed: " + ex.getMessage(), ex);
            }
        }).start();
    }

    private String extractFolderDisplayName(ContentResolver resolver, Uri treeUri, String treeDocId) {
        try {
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId);
            try (Cursor c = resolver.query(
                docUri,
                new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME },
                null,
                null,
                null
            )) {
                if (c != null && c.moveToFirst()) {
                    String name = c.getString(0);
                    if (name != null && !name.trim().isEmpty()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ignored) {
        }
        if (treeDocId != null && !treeDocId.isEmpty()) {
            int slash = treeDocId.lastIndexOf('/');
            int colon = treeDocId.lastIndexOf(':');
            int cut = Math.max(slash, colon);
            if (cut >= 0 && cut < treeDocId.length() - 1) {
                return treeDocId.substring(cut + 1);
            }
        }
        return "Studio Folder";
    }

    @PluginMethod
    public void saveImages(PluginCall call) {
        JSONArray files = call.getArray("files");
        if (files == null || files.length() == 0) {
            call.reject("No images to save");
            return;
        }

        new Thread(() -> {
            try {
                ContentResolver resolver = getContext().getContentResolver();
                int savedCount = 0;

                for (int i = 0; i < files.length(); i++) {
                    JSONObject item = files.getJSONObject(i);
                    String filename = item.optString("filename", "WS-Collage-" + (i + 1) + ".jpg");
                    String mime = item.optString("mime", "image/jpeg");
                    String base64 = item.optString("base64", "");
                    if (base64.isEmpty()) continue;

                    byte[] bytes = Base64.decode(base64, Base64.DEFAULT);

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Images.Media.DISPLAY_NAME, filename);
                        values.put(MediaStore.Images.Media.MIME_TYPE, mime);
                        values.put(
                            MediaStore.Images.Media.RELATIVE_PATH,
                            Environment.DIRECTORY_PICTURES + "/White Serenity Collage"
                        );
                        values.put(MediaStore.Images.Media.IS_PENDING, 1);

                        Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                        if (uri != null) {
                            try (OutputStream out = resolver.openOutputStream(uri)) {
                                if (out != null) {
                                    out.write(bytes);
                                }
                            }
                            values.clear();
                            values.put(MediaStore.Images.Media.IS_PENDING, 0);
                            resolver.update(uri, values, null, null);
                            savedCount++;
                        }
                    } else {
                        File picDir = new File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
                            "White Serenity Collage"
                        );
                        if (!picDir.exists()) picDir.mkdirs();
                        File outFile = new File(picDir, filename);
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bytes);
                        }
                        MediaScannerConnection.scanFile(
                            getContext(),
                            new String[] { outFile.getAbsolutePath() },
                            new String[] { mime },
                            null
                        );
                        savedCount++;
                    }
                }

                JSObject ret = new JSObject();
                ret.put("saved", savedCount);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("Save failed: " + ex.getMessage(), ex);
            }
        }).start();
    }

    @PluginMethod
    public void shareImages(PluginCall call) {
        JSONArray files = call.getArray("files");
        if (files == null || files.length() == 0) {
            call.reject("No images to share");
            return;
        }

        new Thread(() -> {
            try {
                File shareDir = new File(getContext().getCacheDir(), "ws_share");
                if (!shareDir.exists()) shareDir.mkdirs();

                ArrayList<Uri> uris = new ArrayList<>();
                String authority = getContext().getPackageName() + ".fileprovider";
                String lastMime = "image/jpeg";

                for (int i = 0; i < files.length(); i++) {
                    JSONObject item = files.getJSONObject(i);
                    String filename = item.optString("filename", "WS-Collage-" + (i + 1) + ".jpg");
                    lastMime = item.optString("mime", "image/jpeg");
                    String base64 = item.optString("base64", "");
                    if (base64.isEmpty()) continue;

                    byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                    File outFile = new File(shareDir, filename);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                    uris.add(FileProvider.getUriForFile(getContext(), authority, outFile));
                }

                if (uris.isEmpty()) {
                    call.reject("No valid images prepared for share");
                    return;
                }

                final String mimeFinal = lastMime;
                getActivity().runOnUiThread(() -> {
                    Intent intent;
                    if (uris.size() == 1) {
                        intent = new Intent(Intent.ACTION_SEND);
                        intent.setType(mimeFinal);
                        intent.putExtra(Intent.EXTRA_STREAM, uris.get(0));
                    } else {
                        intent = new Intent(Intent.ACTION_SEND_MULTIPLE);
                        intent.setType("image/*");
                        intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
                    }
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    getActivity().startActivity(Intent.createChooser(intent, "Share Collage"));
                    call.resolve();
                });
            } catch (Exception ex) {
                call.reject("Share failed: " + ex.getMessage(), ex);
            }
        }).start();
    }
}
