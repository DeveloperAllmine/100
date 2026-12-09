import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

export type PhotoSource = 'camera' | 'library';

type T = (key: string) => string;

/** Fotoğrafın yerel adresi; vazgeçilirse ya da kamera izni yoksa (uyarı gösterilir) null. */
export async function pickPhoto(source: PhotoSource, t: T) {
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    Alert.alert(t('home.cameraDenied'));
    return null;
  }
  // Sunucu HEIC kabul etmez; "Compatible" iOS seçicisine fotoğrafı JPEG'e çevirtir.
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.8,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  };
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.assets?.[0];
  return result.canceled || !asset ? null : asset.uri;
}

/** Profil fotoğrafı için galeriden kare kırpılmış fotoğraf; vazgeçilirse null. */
export async function pickAvatar() {
  // Sunucu HEIC kabul etmez; "Compatible" iOS seçicisine fotoğrafı JPEG'e çevirtir.
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  const asset = result.assets?.[0];
  return result.canceled || !asset ? null : asset.uri;
}
