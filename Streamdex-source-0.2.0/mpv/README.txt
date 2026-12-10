Streamdex needs mpv here.

Copy these files from your existing Streamdex installation (or a Windows mpv download):

  mpv.exe
  mpv.com
  d3dcompiler_43.dll
  fonts.conf
  curl-ca-bundle.crt

The source zip leaves out the large third-party mpv binary; curl-ca-bundle.crt is included.
Keep curl-ca-bundle.crt next to mpv.exe so HTTPS debrid and addon streams verify correctly.
